import type { SpeechConfig } from './SpeechConfig';
import type { SpeechError } from './SpeechError';
import type { SpeechResult } from './SpeechResult';

/**
 * Common interface that every speech engine adapter must implement.
 *
 * Lifecycle:
 *  1. `initialize(config)` — load models, validate config.
 *  2. `startListening(sessionId)` — begin audio capture + recognition.
 *  3. `stopListening()` — flush audio, await final result.
 *  4. `destroy()` — release all native resources.
 *
 * At any point `cancel()` can be used to abort the current session without
 * waiting for a final result.
 */
export interface SpeechEngineAdapter {
  /**
   * Prepares the engine for use (loads model, validates language, etc.).
   * Must be called before `startListening`.
   * @throws {SpeechError} if initialization fails.
   */
  initialize(config: SpeechConfig): Promise<void>;

  /**
   * Starts a new recognition session identified by `sessionId`.
   * Results emitted before this call, or from a different session, are ignored.
   * @throws {SpeechError} if the engine cannot start.
   */
  startListening(sessionId: string): Promise<void>;

  /**
   * Signals end-of-speech and waits for the engine to flush its buffer.
   * The adapter should still emit a final `SpeechResult` after this call.
   */
  stopListening(): Promise<void>;

  /**
   * Aborts the current session immediately without awaiting a final result.
   */
  cancel(): Promise<void>;

  /**
   * Releases all engine resources (models, audio buffers, subscriptions).
   * The adapter is unusable after this call.
   */
  destroy(): Promise<void>;

  /**
   * Registers a callback that will be invoked for every partial or final
   * `SpeechResult` produced during any active session.
   * @returns An unsubscribe function that removes the callback.
   */
  onResult(callback: (result: SpeechResult) => void): () => void;

  /**
   * Registers a callback that will be invoked when the engine encounters an
   * unrecoverable error during a session.
   * @returns An unsubscribe function that removes the callback.
   */
  onError(callback: (error: SpeechError) => void): () => void;
}
