import { SherpaSpeechEngine } from '../../engine/voice/SherpaSpeechEngine';
import type { SpeechConfig } from '../contracts/SpeechConfig';
import type { SpeechEngineAdapter } from '../contracts/SpeechEngine';
import type { SpeechError, SpeechErrorCode } from '../contracts/SpeechError';
import type { SpeechResult } from '../contracts/SpeechResult';

/**
 * Wraps the singleton `SherpaSpeechEngine` behind the `SpeechEngineAdapter`
 * interface so the `SpeechEngineManager` can drive it through a uniform API.
 *
 * Because `SherpaSpeechEngine` is a singleton, only one `SherpaOnnxAdapter`
 * should be active at a time (enforced by `SpeechEngineManager`).
 *
 * Session guarding: events arriving after `currentSessionId` has been cleared
 * (e.g. after a `cancel()` call) are silently dropped.
 */
export class SherpaOnnxAdapter implements SpeechEngineAdapter {
  private currentSessionId: string | null = null;

  /** Registered result listeners. */
  private resultCallbacks: Set<(result: SpeechResult) => void> = new Set();
  /** Registered error listeners. */
  private errorCallbacks: Set<(error: SpeechError) => void> = new Set();

  /** Stored config for emitting language info alongside results. */
  private config: SpeechConfig | null = null;

  // ─── SpeechEngineAdapter ──────────────────────────────────────────────────

  /**
   * Initialises the Sherpa-ONNX engine with the model path derived from
   * `config.modelId`.  Throws a `SpeechError` with code `MODEL_LOAD_FAILED`
   * if the engine fails to initialise.
   */
  async initialize(config: SpeechConfig): Promise<void> {
    this.config = config;

    const modelPathConfig = config.modelId
      ? { modelPath: { type: 'file' as const, path: config.modelId } }
      : undefined;

    const ok = await SherpaSpeechEngine.getInstance().init(modelPathConfig);
    if (!ok) {
      const err: SpeechError = {
        code: 'MODEL_LOAD_FAILED',
        message:
          'Sherpa-ONNX engine failed to initialise. Check that the model path is correct and the model files are present.',
      };
      throw err;
    }
  }

  /**
   * Begins a streaming recognition session.  Wires up `SherpaSpeechEngine`
   * callbacks so that partial / final results and errors are forwarded to
   * registered subscribers.
   */
  async startListening(sessionId: string): Promise<void> {
    this.currentSessionId = sessionId;
    const engine = SherpaSpeechEngine.getInstance();

    engine.setCallbacks({
      onPartialResult: (text: string) => {
        const sid = this.currentSessionId;
        if (!sid) return;
        this.emitResult({
          sessionId: sid,
          text,
          isFinal: false,
          language: this.config?.language,
        });
      },
      onFinalResult: (text: string) => {
        const sid = this.currentSessionId;
        if (!sid) return;
        this.emitResult({
          sessionId: sid,
          text,
          isFinal: true,
          language: this.config?.language,
        });
        this.currentSessionId = null;
      },
      onError: (message: string) => {
        const sid = this.currentSessionId;
        if (!sid) return;
        this.emitError({
          code: this.mapErrorMessage(message),
          message,
          sessionId: sid,
        });
        this.currentSessionId = null;
      },
    });

    const started = await engine.startListening();
    if (!started) {
      this.currentSessionId = null;
      const err: SpeechError = {
        code: 'ENGINE_UNAVAILABLE',
        message: 'Sherpa-ONNX engine could not start a recognition stream.',
        sessionId,
      };
      this.emitError(err);
    }
  }

  /**
   * Signals end-of-speech to the Sherpa engine.  The engine will flush its
   * buffer and fire `onFinalResult` before transitioning to IDLE.
   */
  async stopListening(): Promise<void> {
    await SherpaSpeechEngine.getInstance().stopListening();
  }

  /**
   * Immediately aborts the current session (delegates to `stopListening`).
   */
  async cancel(): Promise<void> {
    this.currentSessionId = null;
    await this.stopListening();
  }

  /**
   * Releases all Sherpa-ONNX native resources.
   */
  async destroy(): Promise<void> {
    this.currentSessionId = null;
    this.resultCallbacks.clear();
    this.errorCallbacks.clear();
    await SherpaSpeechEngine.getInstance().destroy();
  }

  /**
   * Registers a callback for `SpeechResult` events.
   * @returns Unsubscribe function.
   */
  onResult(callback: (result: SpeechResult) => void): () => void {
    this.resultCallbacks.add(callback);
    return () => this.resultCallbacks.delete(callback);
  }

  /**
   * Registers a callback for `SpeechError` events.
   * @returns Unsubscribe function.
   */
  onError(callback: (error: SpeechError) => void): () => void {
    this.errorCallbacks.add(callback);
    return () => this.errorCallbacks.delete(callback);
  }

  // ─── Private helpers ──────────────────────────────────────────────────────

  /**
   * Maps a free-form Sherpa error message to a canonical `SpeechErrorCode`.
   */
  private mapErrorMessage(message: string): SpeechErrorCode {
    const lower = message.toLowerCase();
    if (lower.includes('model') && lower.includes('not')) return 'MODEL_NOT_INSTALLED';
    if (lower.includes('model')) return 'MODEL_LOAD_FAILED';
    if (lower.includes('permission')) return 'PERMISSION_DENIED';
    if (lower.includes('no speech') || lower.includes('silence')) return 'NO_SPEECH';
    if (lower.includes('audio') || lower.includes('microphone')) return 'AUDIO_ERROR';
    if (lower.includes('cancel')) return 'CANCELLED';
    return 'RECOGNITION_ERROR';
  }

  /** Dispatches a result to all registered callbacks. */
  private emitResult(result: SpeechResult): void {
    for (const cb of this.resultCallbacks) {
      try {
        cb(result);
      } catch (err) {
        console.warn('[SherpaOnnxAdapter] Result callback threw:', err);
      }
    }
  }

  /** Dispatches an error to all registered callbacks. */
  private emitError(error: SpeechError): void {
    for (const cb of this.errorCallbacks) {
      try {
        cb(error);
      } catch (err) {
        console.warn('[SherpaOnnxAdapter] Error callback threw:', err);
      }
    }
  }
}
