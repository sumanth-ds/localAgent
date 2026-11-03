/**
 * Canonical error codes for the Kyvanta speech recognition subsystem.
 * All adapters translate engine-specific errors into one of these codes.
 */
export type SpeechErrorCode =
  | 'PERMISSION_DENIED'
  | 'ENGINE_UNAVAILABLE'
  | 'LANGUAGE_UNSUPPORTED'
  | 'MODEL_NOT_INSTALLED'
  | 'MODEL_LOAD_FAILED'
  | 'NETWORK_REQUIRED'
  | 'NO_SPEECH'
  | 'AUDIO_ERROR'
  | 'RECOGNITION_ERROR'
  | 'CANCELLED';

/**
 * Structured error type emitted by speech engine adapters.
 */
export type SpeechError = {
  /** Machine-readable error code. */
  code: SpeechErrorCode;
  /** Human-readable description suitable for logging. */
  message: string;
  /** Session ID if a session was active when the error occurred. */
  sessionId?: string;
};
