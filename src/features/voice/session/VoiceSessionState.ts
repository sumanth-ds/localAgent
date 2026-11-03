/**
 * @file VoiceSessionState.ts
 * @description State machine definition for the Kyvanta voice session lifecycle.
 *
 * The session moves through a well-defined set of statuses driven by discrete
 * events.  Invalid transitions are silently ignored (with a console.warn) so
 * callers never need to guard against illegal event/state combinations.
 */

// ─── Status ───────────────────────────────────────────────────────────────────

/**
 * Every possible status the voice session can occupy.
 *
 * Nominal (happy-path) flow:
 *   IDLE → REQUESTING_PERMISSION → INITIALIZING_ENGINE → LISTENING
 *       → PROCESSING_FINAL_RESULT → LLM_PROCESSING → SPEAKING → IDLE
 *
 * Error statuses are terminal until a RESET event is received.
 */
export type VoiceSessionStatus =
  | 'IDLE'
  | 'REQUESTING_PERMISSION'
  | 'INITIALIZING_ENGINE'
  | 'LISTENING'
  | 'PROCESSING_FINAL_RESULT'
  | 'TRANSCRIPT_READY'
  | 'LLM_PROCESSING'
  | 'SPEAKING'
  // ── Error states ──────────────────────────────────────────
  | 'PERMISSION_DENIED'
  | 'ENGINE_UNAVAILABLE'
  | 'MODEL_LOADING_FAILED'
  | 'LANGUAGE_UNSUPPORTED'
  | 'NO_SPEECH_DETECTED'
  | 'RECOGNITION_FAILED'
  | 'AUDIO_INTERRUPTED';

// ─── Events ───────────────────────────────────────────────────────────────────

/**
 * Every discrete event that can drive a status transition.
 */
export type VoiceSessionEvent =
  | 'USER_ACTIVATE'
  | 'PERMISSION_GRANTED'
  | 'PERMISSION_DENIED'
  | 'ENGINE_READY'
  | 'ENGINE_FAILED'
  | 'PARTIAL_TRANSCRIPT'
  | 'FINAL_TRANSCRIPT'
  | 'USER_CANCEL'
  | 'TRANSCRIPT_ACCEPTED'
  | 'LLM_RESPONSE_READY'
  | 'TTS_COMPLETE'
  | 'CONTINUE_LISTENING'
  | 'ERROR'
  | 'RESET';

// ─── Transition table ─────────────────────────────────────────────────────────

/**
 * Deterministic transition table: `SESSION_TRANSITIONS[currentStatus][event]`
 * returns the next status, or `undefined` if the event is invalid in the
 * current status (the controller should warn and ignore).
 */
export const SESSION_TRANSITIONS: Record<
  VoiceSessionStatus,
  Partial<Record<VoiceSessionEvent, VoiceSessionStatus>>
> = {
  IDLE: {
    USER_ACTIVATE: 'REQUESTING_PERMISSION',
    RESET: 'IDLE',
  },
  REQUESTING_PERMISSION: {
    PERMISSION_GRANTED: 'INITIALIZING_ENGINE',
    PERMISSION_DENIED: 'PERMISSION_DENIED',
    RESET: 'IDLE',
  },
  INITIALIZING_ENGINE: {
    ENGINE_READY: 'LISTENING',
    ENGINE_FAILED: 'ENGINE_UNAVAILABLE',
    RESET: 'IDLE',
  },
  LISTENING: {
    PARTIAL_TRANSCRIPT: 'LISTENING',
    FINAL_TRANSCRIPT: 'PROCESSING_FINAL_RESULT',
    USER_CANCEL: 'IDLE',
    ERROR: 'RECOGNITION_FAILED',
    RESET: 'IDLE',
  },
  PROCESSING_FINAL_RESULT: {
    TRANSCRIPT_ACCEPTED: 'LLM_PROCESSING',
    RESET: 'IDLE',
  },
  TRANSCRIPT_READY: {
    TRANSCRIPT_ACCEPTED: 'LLM_PROCESSING',
    RESET: 'IDLE',
  },
  LLM_PROCESSING: {
    LLM_RESPONSE_READY: 'SPEAKING',
    RESET: 'IDLE',
  },
  SPEAKING: {
    TTS_COMPLETE: 'IDLE',
    CONTINUE_LISTENING: 'LISTENING',
    RESET: 'IDLE',
  },
  // ── Error states: accept RESET and allow re-activation ────────────────────
  PERMISSION_DENIED: {
    RESET: 'IDLE',
    USER_ACTIVATE: 'REQUESTING_PERMISSION',
  },
  ENGINE_UNAVAILABLE: {
    RESET: 'IDLE',
    USER_ACTIVATE: 'REQUESTING_PERMISSION',
  },
  MODEL_LOADING_FAILED: {
    RESET: 'IDLE',
    USER_ACTIVATE: 'REQUESTING_PERMISSION',
  },
  LANGUAGE_UNSUPPORTED: {
    RESET: 'IDLE',
  },
  NO_SPEECH_DETECTED: {
    RESET: 'IDLE',
    USER_ACTIVATE: 'REQUESTING_PERMISSION',
  },
  RECOGNITION_FAILED: {
    RESET: 'IDLE',
    USER_ACTIVATE: 'REQUESTING_PERMISSION',
  },
  AUDIO_INTERRUPTED: {
    RESET: 'IDLE',
    USER_ACTIVATE: 'REQUESTING_PERMISSION',
  },
};
