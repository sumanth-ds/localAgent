import type { ResolvedSpeechConfig, UserSpeechPreferences } from '../contracts/SpeechConfig';
import type { SpeechEngineAdapter } from '../contracts/SpeechEngine';
import type { SpeechError } from '../contracts/SpeechError';
import type { SpeechResult } from '../contracts/SpeechResult';
import type { DeviceCapabilities } from '../device/DeviceCapabilityService';
import type { SpeechModelManifest } from '../models/SpeechModelCatalog';
import { resolveEngine, resolveSpeechModel } from './SpeechCapabilityResolver';
import { validateSpeechPreferences, validateResolvedConfig } from './SpeechConfigValidator';
import { createAdapter } from './SpeechEngineFactory';
import { Logger } from '../../engine/diagnostics/Logger';

/**
 * Generates a unique session identifier.
 * Uses `crypto.randomUUID()` when available, falling back to a timestamp +
 * random-number string that is unique enough for session tracking purposes.
 */
function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

/**
 * Central orchestrator for the Kyvanta speech recognition subsystem.
 *
 * Typical lifecycle:
 * ```
 * const manager = new SpeechEngineManager();
 * const config  = await manager.prepare(prefs, device, installedModels);
 * const off     = manager.onResult(r => console.log(r.text));
 * const sid     = await manager.startSession();
 * // ... user speaks ...
 * await manager.stopSession();
 * off();           // unsubscribe
 * await manager.destroy();
 * ```
 *
 * Multiple calls to `onResult` / `onError` are supported simultaneously.
 * Calling `prepare()` while a session is active will cancel that session first.
 */
export class SpeechEngineManager {
  private activeAdapter: SpeechEngineAdapter | null = null;
  private activeConfig: ResolvedSpeechConfig | null = null;
  private activeSessionId: string | null = null;

  /** Global result subscribers — survive across adapter re-creations. */
  private resultListeners: Set<(result: SpeechResult) => void> = new Set();
  /** Global error subscribers — survive across adapter re-creations. */
  private errorListeners: Set<(error: SpeechError) => void> = new Set();

  /** Unsubscribe handles returned by the active adapter. */
  private adapterResultUnsub: (() => void) | null = null;
  private adapterErrorUnsub: (() => void) | null = null;

  // ─── Public API ───────────────────────────────────────────────────────────

  /**
   * Resolves user preferences + device capabilities into a `ResolvedSpeechConfig`,
   * creates the appropriate adapter, and initialises it.
   *
   * If another session is currently active it is cancelled before proceeding.
   *
   * @param prefs          User speech preferences.
   * @param device         Device hardware capabilities.
   * @param installedModels Sherpa models currently installed on-device.
   * @returns              The resolved config used to initialise the adapter.
   * @throws               `SpeechError` or `Error` if validation / init fails.
   */
  async prepare(
    prefs: UserSpeechPreferences,
    device: DeviceCapabilities,
    installedModels: SpeechModelManifest[]
  ): Promise<ResolvedSpeechConfig> {
    // Cancel any active session before re-configuring
    if (this.activeSessionId) {
      await this.cancelSession().catch((err: unknown) => {
        Logger.debug('SpeechEngineManager', 'cancelSession threw during prepare', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }

    // Destroy the previous adapter
    if (this.activeAdapter) {
      await this.activeAdapter.destroy().catch((err: unknown) => {
        Logger.debug('SpeechEngineManager', 'activeAdapter.destroy threw during prepare', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
      this.activeAdapter = null;
    }
    this.disconnectAdapterListeners();

    // 1. Validate preferences
    const prefValidation = validateSpeechPreferences(prefs);
    if (!prefValidation.valid) {
      throw new Error(`Invalid speech preferences: ${prefValidation.reason}`);
    }

    // 2. Resolve engine
    const engineId = resolveEngine(prefs, device, installedModels);

    // 3. Resolve Sherpa model (if needed)
    let modelId: string | undefined = prefs.selectedModelId;
    if (engineId === 'sherpa-onnx' && !modelId) {
      const candidates = resolveSpeechModel(
        installedModels,
        device,
        prefs.language,
        prefs.performanceProfile
      );
      if (candidates.length === 0) {
        throw new Error(
          `No installed Sherpa-ONNX model found for language "${prefs.language}" that is compatible with this device.`
        );
      }
      modelId = candidates[0].id;
    }

    // 4. Build resolved config
    const resolved: ResolvedSpeechConfig = {
      engine: engineId,
      language: prefs.language,
      modelId,
      offlineOnly: prefs.offlineOnly,
      performanceProfile: prefs.performanceProfile,
      threadCount: device.cpuCores > 4 ? 4 : device.cpuCores,
      executionProvider: 'cpu',
    };

    // 5. Validate resolved config
    const configValidation = validateResolvedConfig(resolved);
    if (!configValidation.valid) {
      throw new Error(`Invalid resolved speech config: ${configValidation.reason}`);
    }

    // 6. Create and initialise adapter
    const adapter = createAdapter(engineId);

    // Wire adapter events → global listeners
    this.adapterResultUnsub = adapter.onResult((result) => {
      for (const cb of this.resultListeners) {
        try { cb(result); } catch (e) { console.warn('[SpeechEngineManager] result cb threw:', e); }
      }
    });
    this.adapterErrorUnsub = adapter.onError((error) => {
      for (const cb of this.errorListeners) {
        try { cb(error); } catch (e) { console.warn('[SpeechEngineManager] error cb threw:', e); }
      }
    });

    await adapter.initialize(resolved);

    this.activeAdapter = adapter;
    this.activeConfig = resolved;

    return resolved;
  }

  /**
   * Starts a new listening session.
   * @returns The unique session ID for this session.
   * @throws  `Error` if `prepare()` has not been called first.
   */
  async startSession(): Promise<string> {
    if (!this.activeAdapter) {
      throw new Error(
        'SpeechEngineManager.prepare() must be called before startSession().'
      );
    }

    const sessionId = generateSessionId();
    this.activeSessionId = sessionId;
    await this.activeAdapter.startListening(sessionId);
    return sessionId;
  }

  /**
   * Stops the current listening session cleanly, allowing the engine to flush
   * any buffered audio and emit a final result.
   */
  async stopSession(): Promise<void> {
    if (!this.activeAdapter) return;
    try {
      await this.activeAdapter.stopListening();
    } finally {
      this.activeSessionId = null;
    }
  }

  /**
   * Cancels the current listening session immediately without waiting for a
   * final result.
   */
  async cancelSession(): Promise<void> {
    if (!this.activeAdapter) return;
    this.activeSessionId = null;
    try {
      await this.activeAdapter.cancel();
    } catch (e) {
      Logger.debug('SpeechEngineManager', 'activeAdapter.cancel threw', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  /**
   * Registers a global result callback that receives results from every session.
   * @returns Unsubscribe function.
   */
  onResult(cb: (result: SpeechResult) => void): () => void {
    this.resultListeners.add(cb);
    return () => this.resultListeners.delete(cb);
  }

  /**
   * Registers a global error callback that receives errors from every session.
   * @returns Unsubscribe function.
   */
  onError(cb: (error: SpeechError) => void): () => void {
    this.errorListeners.add(cb);
    return () => this.errorListeners.delete(cb);
  }

  /**
   * Tears down the active adapter and releases all resources.
   * After calling this method, `prepare()` must be called again before use.
   */
  async destroy(): Promise<void> {
    await this.cancelSession().catch((err: unknown) => {
      Logger.debug('SpeechEngineManager', 'cancelSession threw during destroy', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
    this.disconnectAdapterListeners();
    if (this.activeAdapter) {
      await this.activeAdapter.destroy().catch((err: unknown) => {
        Logger.debug('SpeechEngineManager', 'activeAdapter.destroy threw during destroy', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
      this.activeAdapter = null;
    }
    this.activeConfig = null;
    this.resultListeners.clear();
    this.errorListeners.clear();
  }

  // ─── Private helpers ──────────────────────────────────────────────────────

  /**
   * Removes the adapter-level event wires (does not clear global listeners).
   */
  private disconnectAdapterListeners(): void {
    this.adapterResultUnsub?.();
    this.adapterErrorUnsub?.();
    this.adapterResultUnsub = null;
    this.adapterErrorUnsub = null;
  }
}
