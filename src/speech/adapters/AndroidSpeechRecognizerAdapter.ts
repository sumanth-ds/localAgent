import ExpoVoiceService, { eventEmitter } from '../../../modules/expo-voice-service/src';
import type { SpeechConfig } from '../contracts/SpeechConfig';
import type { SpeechEngineAdapter } from '../contracts/SpeechEngine';
import type { SpeechError } from '../contracts/SpeechError';
import type { SpeechResult } from '../contracts/SpeechResult';
import { Logger } from '../../engine/diagnostics/Logger';

/**
 * Wraps the Expo-based Android Speech Recognizer behind the `SpeechEngineAdapter`
 * interface.  All native events from `ExpoVoiceService` are translated into
 * typed `SpeechResult` / `SpeechError` values and forwarded to registered
 * callbacks.
 *
 * Session guarding: events emitted after a session has been cancelled or
 * superseded are silently dropped by comparing against `currentSessionId`.
 */
export class AndroidSpeechRecognizerAdapter implements SpeechEngineAdapter {
  private config: SpeechConfig | null = null;
  private currentSessionId: string | null = null;

  /** Registered result listeners. */
  private resultCallbacks: Set<(result: SpeechResult) => void> = new Set();
  /** Registered error listeners. */
  private errorCallbacks: Set<(error: SpeechError) => void> = new Set();

  /** Native event subscriptions that must be removed on destroy. */
  private subscriptions: Array<{ remove: () => void }> = [];

  // ─── SpeechEngineAdapter ──────────────────────────────────────────────────

  /**
   * Validates the config, checks offline availability when `offlineOnly` is
   * set, and wires up native event listeners.
   */
  async initialize(config: SpeechConfig): Promise<void> {
    this.config = config;

    if (config.offlineOnly && config.language) {
      await this.assertLanguageInstalledOnDevice(config.language);
    }

    this.attachNativeListeners();
  }

  /**
   * Begins audio capture and starts speech recognition for the given session.
   * Stores `sessionId` so stale events from a previous session are ignored.
   */
  async startListening(sessionId: string): Promise<void> {
    this.currentSessionId = sessionId;

    if (!ExpoVoiceService) {
      this.emitError({
        code: 'ENGINE_UNAVAILABLE',
        message: 'ExpoVoiceService native module is not available.',
        sessionId,
      });
      return;
    }

    try {
      const captureStarted = await ExpoVoiceService.startVoiceCapture?.();
      if (captureStarted === false) {
        throw new Error('Android could not start the microphone foreground service.');
      }
      await ExpoVoiceService.startSpeechRecognition(this.config?.language || undefined);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to start speech recognition.';
      this.emitError({ code: 'AUDIO_ERROR', message, sessionId });
    }
  }

  /**
   * Stops speech recognition and audio capture, flushing any pending audio.
   */
  async stopListening(): Promise<void> {
    if (!ExpoVoiceService) return;
    try {
      await ExpoVoiceService.stopSpeechRecognition();
    } catch (e) {
      Logger.debug('AndroidSpeechRecognizerAdapter', 'stopSpeechRecognition error', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
    try {
      await ExpoVoiceService.stopVoiceCapture?.();
    } catch (e) {
      Logger.debug('AndroidSpeechRecognizerAdapter', 'stopVoiceCapture error', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  /**
   * Cancels the current session immediately without waiting for a final result.
   */
  async cancel(): Promise<void> {
    this.currentSessionId = null;
    if (!ExpoVoiceService) return;
    try {
      await ExpoVoiceService.cancelSpeechRecognition?.();
    } catch (e) {
      Logger.debug('AndroidSpeechRecognizerAdapter', 'cancelSpeechRecognition error', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
    try {
      await ExpoVoiceService.stopVoiceCapture?.();
    } catch (e) {
      Logger.debug('AndroidSpeechRecognizerAdapter', 'stopVoiceCapture on cancel error', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  /**
   * Cancels any active session and removes all native event subscriptions.
   */
  async destroy(): Promise<void> {
    await this.cancel();
    this.removeNativeListeners();
    this.resultCallbacks.clear();
    this.errorCallbacks.clear();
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
   * Throws a `SpeechError` if the given language is not installed on the device
   * when offline-only mode is requested.
   */
  private async assertLanguageInstalledOnDevice(language: string): Promise<void> {
    try {
      const support = await ExpoVoiceService?.getSpeechRecognitionLanguages();
      if (!support) return; // cannot verify — allow through

      const entry = support.languages.find(
        (l: { tag: string; status: string }) => l.tag.toLowerCase() === language.toLowerCase()
      );

      if (!entry || entry.status !== 'installed') {
        const err: SpeechError = {
          code: 'NETWORK_REQUIRED',
          message: `Language "${language}" is not installed on-device. Either install it or disable offline-only mode.`,
        };
        throw err;
      }
    } catch (err: unknown) {
      // Re-throw SpeechErrors as-is; wrap anything else
      if (err && typeof err === 'object' && 'code' in err && 'message' in err) {
        throw err;
      }
      // Native call failed — allow through (fail-open)
      console.warn('[AndroidSpeechRecognizerAdapter] Language check failed:', err);
    }
  }

  /**
   * Attaches listeners to the ExpoVoiceService event emitter.
   * Must be called once per `initialize()`.
   */
  private attachNativeListeners(): void {
    this.removeNativeListeners(); // Prevent duplicate subscriptions

    const emitter = eventEmitter as { addListener: (name: string, cb: (data: unknown) => void) => { remove: () => void } } | null;
    if (!emitter || typeof emitter.addListener !== 'function') return;

    this.subscriptions.push(
      emitter.addListener('onSpeechPartialResults', (data: unknown) => {
        const event = data as { text?: string } | null;
        const sessionId = this.currentSessionId;
        if (!sessionId || !event?.text) return;
        this.emitResult({
          sessionId,
          text: event.text,
          isFinal: false,
          language: this.config?.language,
        });
      })
    );

    this.subscriptions.push(
      emitter.addListener('onSpeechResults', (data: unknown) => {
        const event = data as { text?: string } | null;
        const sessionId = this.currentSessionId;
        if (!sessionId) return;
        this.emitResult({
          sessionId,
          text: event?.text ?? '',
          isFinal: true,
          language: this.config?.language,
        });
        // Session is complete; clear so stale events are dropped
        this.currentSessionId = null;
      })
    );

    this.subscriptions.push(
      emitter.addListener('onSpeechError', (data: unknown) => {
        const event = data as { message?: string; code?: number; soft?: boolean } | null;
        const sessionId = this.currentSessionId;
        if (!sessionId) return;

        const message = event?.message || 'Speech recognition error';
        const isSoft =
          event?.soft ||
          message.toLowerCase().includes('no speech') ||
          message.toLowerCase().includes('no match');

        this.emitError({
          code: isSoft ? 'NO_SPEECH' : 'RECOGNITION_ERROR',
          message,
          sessionId,
        });
        this.currentSessionId = null;
      })
    );
  }

  /** Removes all active native event subscriptions. */
  private removeNativeListeners(): void {
    for (const sub of this.subscriptions) {
      try {
        sub.remove();
      } catch (e) {
        Logger.debug('AndroidSpeechRecognizerAdapter', 'sub.remove error', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    this.subscriptions = [];
  }

  /** Dispatches a result to all registered callbacks. */
  private emitResult(result: SpeechResult): void {
    for (const cb of this.resultCallbacks) {
      try {
        cb(result);
      } catch (err) {
        console.warn('[AndroidSpeechRecognizerAdapter] Result callback threw:', err);
      }
    }
  }

  /** Dispatches an error to all registered callbacks. */
  private emitError(error: SpeechError): void {
    for (const cb of this.errorCallbacks) {
      try {
        cb(error);
      } catch (err) {
        console.warn('[AndroidSpeechRecognizerAdapter] Error callback threw:', err);
      }
    }
  }
}
