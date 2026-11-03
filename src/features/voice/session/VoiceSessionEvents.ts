/**
 * @file VoiceSessionEvents.ts
 * @description Typed event shapes emitted by {@link VoiceSessionController}.
 *
 * Consumers can discriminate on the `type` field to narrow to a specific event:
 * ```ts
 * controller.onStatusChange((status) => { ... }); // typed callback
 * // or work with raw VoiceSessionAnyEvent in an event bus / middleware
 * ```
 */

import type { VoiceSessionStatus } from './VoiceSessionState';

// ─── Individual event shapes ──────────────────────────────────────────────────

/**
 * Emitted whenever a partial or final transcript is produced by the engine.
 */
export type VoiceSessionResultEvent = {
  type: 'RESULT';
  /** Session identifier that ties this result to an active listening session. */
  sessionId: string;
  /** Recognized text. */
  text: string;
  /** `true` when this is the committed, final transcript for the utterance. */
  isFinal: boolean;
};

/**
 * Emitted when the controller encounters an unrecoverable error during any
 * phase of the session lifecycle.
 */
export type VoiceSessionErrorEvent = {
  type: 'ERROR';
  /** Session identifier, if one was active when the error occurred. */
  sessionId: string;
  /** Machine-readable error code (mirrors {@link SpeechErrorCode} where applicable). */
  code: string;
  /** Human-readable description, suitable for logging or display. */
  message: string;
};

/**
 * Emitted after every successful state transition inside the controller.
 */
export type VoiceSessionStatusEvent = {
  type: 'STATUS_CHANGE';
  /** The status the controller just entered. */
  status: VoiceSessionStatus;
  /** The status the controller was in immediately before this transition. */
  previousStatus: VoiceSessionStatus;
};

// ─── Union type ───────────────────────────────────────────────────────────────

/**
 * Discriminated union of all events that can be emitted by the
 * {@link VoiceSessionController}.  Useful for generic event-bus integrations.
 */
export type VoiceSessionAnyEvent =
  | VoiceSessionResultEvent
  | VoiceSessionErrorEvent
  | VoiceSessionStatusEvent;
