/**
 * @file VoiceSessionController.ts
 * @description Orchestrates the full Kyvanta voice session lifecycle:
 *   permission → engine init → listening → result handling → LLM → TTS.
 *
 * The controller is a thin coordinator that holds a state machine
 * ({@link SESSION_TRANSITIONS}) and delegates the heavy lifting to
 * {@link SpeechEngineManager}.  All status changes are broadcast to registered
 * listeners so the UI can react without polling.
 *
 * Typical usage:
 * ```ts
 * const controller = new VoiceSessionController();
 * controller.onStatusChange((s) => setUiStatus(s));
 * controller.onResult((text, isFinal) => showTranscript(text));
 * controller.onError((code, msg) => showError(msg));
 * await controller.activate();        // user taps the mic button
 * // …user speaks…
 * await controller.stopListening();   // hand off to LLM
 * controller.onTtsComplete();         // TTS finished → back to IDLE
 * ```
 */

import { PermissionsAndroid, Platform } from 'react-native';
import { SpeechEngineManager } from '../../../speech/manager/SpeechEngineManager';
import { getDeviceCapabilities } from '../../../speech/device/DeviceCapabilityService';
import { useSpeechPreferencesStore } from '../../../state/useSpeechPreferencesStore';
import {
  SESSION_TRANSITIONS,
  VoiceSessionStatus,
  VoiceSessionEvent,
} from './VoiceSessionState';
import type { SpeechModelManifest } from '../../../speech/models/SpeechModelCatalog';
import type { SpeechResult } from '../../../speech/contracts/SpeechResult';
import type { SpeechError } from '../../../speech/contracts/SpeechError';

// ─── VoiceSessionController ───────────────────────────────────────────────────

/**
 * Orchestrates permission checks, engine lifecycle, and result forwarding for
 * a single logical voice session.
 *
 * The controller is safe to reuse: calling {@link activate} after
 * {@link cancel} is fully supported.
 */
export class VoiceSessionController {
  private status: VoiceSessionStatus = 'IDLE';
  private sessionId: string | null = null;
  private engineManager: SpeechEngineManager;

  /** Unsubscribe handles returned by the engine manager. */
  private engineUnsubs: Array<() => void> = [];

  /** Status-change listeners. */
  private statusListeners: Set<(status: VoiceSessionStatus) => void> = new Set();
  /** Transcript result listeners (text, isFinal). */
  private resultListeners: Set<(text: string, isFinal: boolean) => void> = new Set();
  /** Error listeners (code, message). */
  private errorListeners: Set<(code: string, message: string) => void> = new Set();

  constructor(engineManager?: SpeechEngineManager) {
    this.engineManager = engineManager ?? new SpeechEngineManager();
  }

  // ─── Public API ─────────────────────────────────────────────────────────────

  /**
   * Activates the voice session from a user-initiated gesture (e.g. mic tap).
   *
   * Full lifecycle driven by this call:
   * 1. Transition → `REQUESTING_PERMISSION`
   * 2. Check / request `RECORD_AUDIO` permission (Android only).
   * 3. On grant → transition → `INITIALIZING_ENGINE`
   * 4. Load current speech preferences from the preferences store.
   * 5. Query device capabilities via {@link getDeviceCapabilities}.
   * 6. Call `engineManager.prepare(prefs, deviceCaps, installedModels)`.
   * 7. On success → transition → `LISTENING` → start session.
   *
   * Safe to call again after {@link cancel}; the previous engine resources are
   * cleaned up by `SpeechEngineManager.prepare()` before re-initialising.
   *
   * @param installedModels - Optional list of locally installed Sherpa-ONNX
   *   models.  Passed through to {@link SpeechEngineManager.prepare} for
   *   model selection.
   */
  async activate(installedModels: SpeechModelManifest[] = []): Promise<void> {
    // Guard: ignore if a session is already active
    if (
      this.status !== 'IDLE' &&
      this.status !== 'PERMISSION_DENIED' &&
      this.status !== 'ENGINE_UNAVAILABLE' &&
      this.status !== 'MODEL_LOADING_FAILED' &&
      this.status !== 'NO_SPEECH_DETECTED' &&
      this.status !== 'RECOGNITION_FAILED' &&
      this.status !== 'AUDIO_INTERRUPTED'
    ) {
      console.warn(
        `[VoiceSessionController] activate() called in non-activatable status "${this.status}" — ignoring.`
      );
      return;
    }

    // 1. Request permission
    this.transition('USER_ACTIVATE');

    const hasPermission = await this.ensureAudioPermission();
    if (!hasPermission) {
      this.transition('PERMISSION_DENIED');
      this.emitError('PERMISSION_DENIED', 'Microphone permission was denied by the user.');
      return;
    }

    // 2. Initialise engine
    this.transition('PERMISSION_GRANTED');

    const prefs = useSpeechPreferencesStore.getState().preferences;
    let deviceCaps;
    try {
      deviceCaps = await getDeviceCapabilities();
    } catch (err) {
      // Capability query failed — use an empty caps object; prepare() will handle defaults
      console.warn('[VoiceSessionController] getDeviceCapabilities() failed:', err);
      deviceCaps = undefined as never;
    }

    try {
      await this.engineManager.prepare(
        {
          enginePreference: prefs.enginePreference,
          language: prefs.language,
          offlineOnly: prefs.offlineOnly,
          performanceProfile: prefs.performanceProfile,
        },
        deviceCaps,
        installedModels
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to initialise the speech engine.';
      console.error('[VoiceSessionController] Engine prepare() failed:', err);
      this.transition('ENGINE_FAILED');
      this.emitError('ENGINE_UNAVAILABLE', message);
      return;
    }

    // 3. Wire engine callbacks
    this.detachEngineListeners();
    this.attachEngineListeners();

    // 4. Start listening
    this.transition('ENGINE_READY');
    try {
      this.sessionId = await this.engineManager.startSession();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to start the listening session.';
      console.error('[VoiceSessionController] startSession() failed:', err);
      this.transition('ERROR');
      this.emitError('RECOGNITION_FAILED', message);
    }
  }

  /**
   * Stops active audio capture and signals the engine to flush any buffered
   * audio, triggering a final result.  Transitions to
   * `PROCESSING_FINAL_RESULT` while the engine emits the last transcript.
   *
   * No-op when no session is currently active.
   */
  async stopListening(): Promise<void> {
    if (this.status !== 'LISTENING') return;
    try {
      await this.engineManager.stopSession();
    } catch (err) {
      console.warn('[VoiceSessionController] stopSession() failed:', err);
    }
  }

  /**
   * Aborts the current session immediately and returns to `IDLE`.
   * Safe to call from any status.
   */
  async cancel(): Promise<void> {
    this.detachEngineListeners();
    try {
      await this.engineManager.cancelSession();
    } catch (_) {
      // best-effort
    }
    this.sessionId = null;
    this.transition('USER_CANCEL');
  }

  /**
   * Notifies the controller that TTS playback has finished.
   *
   * @param continueListening - When `true`, the controller will emit
   *   `CONTINUE_LISTENING` to re-enter the `LISTENING` state; otherwise it
   *   emits `TTS_COMPLETE` to return to `IDLE`.
   */
  onTtsComplete(continueListening = false): void {
    if (this.status !== 'SPEAKING') return;
    this.transition(continueListening ? 'CONTINUE_LISTENING' : 'TTS_COMPLETE');
  }

  /**
   * Registers a listener that is called on every status transition.
   *
   * @param cb - Callback receiving the new {@link VoiceSessionStatus}.
   * @returns  An unsubscribe function; call it to remove the listener.
   */
  onStatusChange(cb: (status: VoiceSessionStatus) => void): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  /**
   * Registers a listener that is called for every partial and final
   * transcript produced during an active session.
   *
   * @param cb - Callback receiving the transcript text and whether it is final.
   * @returns  An unsubscribe function.
   */
  onResult(cb: (text: string, isFinal: boolean) => void): () => void {
    this.resultListeners.add(cb);
    return () => this.resultListeners.delete(cb);
  }

  /**
   * Registers a listener that is called when an unrecoverable error occurs.
   *
   * @param cb - Callback receiving a machine-readable error code and a
   *   human-readable message.
   * @returns  An unsubscribe function.
   */
  onError(cb: (code: string, message: string) => void): () => void {
    this.errorListeners.add(cb);
    return () => this.errorListeners.delete(cb);
  }

  /**
   * Returns the controller's current session status.
   */
  getCurrentStatus(): VoiceSessionStatus {
    return this.status;
  }

  /**
   * Tears down all engine resources and clears every listener set.
   * The controller is unusable after this call.
   */
  async destroy(): Promise<void> {
    this.detachEngineListeners();
    try {
      await this.engineManager.destroy();
    } catch (_) {
      // best-effort
    }
    this.statusListeners.clear();
    this.resultListeners.clear();
    this.errorListeners.clear();
    this.sessionId = null;
  }

  // ─── Private helpers ─────────────────────────────────────────────────────────

  /**
   * Applies an event to the current status using {@link SESSION_TRANSITIONS}.
   * Notifies all registered status listeners when the status changes.
   * Logs a warning for invalid (unmapped) transitions and leaves the status
   * unchanged.
   *
   * @param event - The {@link VoiceSessionEvent} to apply.
   */
  private transition(event: VoiceSessionEvent): void {
    const next = SESSION_TRANSITIONS[this.status]?.[event];
    if (next === undefined) {
      console.warn(
        `[VoiceSessionController] Invalid transition: "${event}" in status "${this.status}" — ignoring.`
      );
      return;
    }

    const previous = this.status;
    this.status = next;

    if (next !== previous) {
      for (const cb of this.statusListeners) {
        try {
          cb(next);
        } catch (err) {
          console.warn('[VoiceSessionController] Status listener threw:', err);
        }
      }
    }
  }

  /**
   * Wires the engine manager's result and error events to the controller's
   * listener sets and drives state transitions.
   */
  private attachEngineListeners(): void {
    const unsubResult = this.engineManager.onResult((result: SpeechResult) => {
      // Forward to result listeners
      for (const cb of this.resultListeners) {
        try {
          cb(result.text, result.isFinal);
        } catch (err) {
          console.warn('[VoiceSessionController] Result listener threw:', err);
        }
      }
      // Drive state machine on final result
      if (result.isFinal && this.status === 'LISTENING') {
        this.transition('FINAL_TRANSCRIPT');
      } else if (!result.isFinal && this.status === 'LISTENING') {
        this.transition('PARTIAL_TRANSCRIPT');
      }
    });

    const unsubError = this.engineManager.onError((error: SpeechError) => {
      const { code, message } = error;
      this.emitError(code, message);

      // Map error codes to state machine events
      if (code === 'NO_SPEECH') {
        this.status = 'NO_SPEECH_DETECTED';
        for (const cb of this.statusListeners) {
          try { cb(this.status); } catch (_) { /* best-effort */ }
        }
      } else if (code === 'AUDIO_ERROR') {
        this.status = 'AUDIO_INTERRUPTED';
        for (const cb of this.statusListeners) {
          try { cb(this.status); } catch (_) { /* best-effort */ }
        }
      } else {
        this.transition('ERROR');
      }
    });

    this.engineUnsubs.push(unsubResult, unsubError);
  }

  /** Removes all engine manager subscriptions created by {@link attachEngineListeners}. */
  private detachEngineListeners(): void {
    for (const unsub of this.engineUnsubs) {
      try { unsub(); } catch (_) { /* best-effort */ }
    }
    this.engineUnsubs = [];
  }

  /**
   * Checks (and requests, if needed) the `RECORD_AUDIO` Android permission.
   *
   * Always resolves to `true` on non-Android platforms (iOS handles permissions
   * transparently in the native speech APIs).
   *
   * @returns `true` when the permission is granted; `false` otherwise.
   */
  private async ensureAudioPermission(): Promise<boolean> {
    if (Platform.OS !== 'android') {
      return true;
    }

    try {
      const already = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
      );
      if (already) return true;

      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        {
          title: 'Microphone Permission',
          message:
            'Kyvanta needs access to your microphone for voice recognition.',
          buttonPositive: 'Allow',
          buttonNegative: 'Deny',
          buttonNeutral: 'Ask me later',
        }
      );

      return result === PermissionsAndroid.RESULTS.GRANTED;
    } catch (err) {
      console.error('[VoiceSessionController] Permission check failed:', err);
      return false;
    }
  }

  /**
   * Dispatches an error event to all registered error listeners.
   *
   * @param code    Machine-readable error code.
   * @param message Human-readable description.
   */
  private emitError(code: string, message: string): void {
    for (const cb of this.errorListeners) {
      try {
        cb(code, message);
      } catch (err) {
        console.warn('[VoiceSessionController] Error listener threw:', err);
      }
    }
  }
}
