/**
 * Decoupled Voice Session & State Machine Types (Subsystem 2 & 3).
 *
 * Aligns with DOC-VOICE-007 v3.0.0 Production Architecture.
 */

export type SessionLifecycleState =
  | 'CREATED'
  | 'INITIALIZING'
  | 'ACTIVE'
  | 'STOPPING'
  | 'TERMINATED'
  | 'FAILED';

export type ConversationState =
  | 'IDLE'
  | 'LISTENING'
  | 'TRANSCRIBING'
  | 'PROCESSING'
  | 'SPEAKING'
  | 'WAITING_FOR_CONFIRMATION';

export type AudioEngineState =
  | 'STOPPED'
  | 'CAPTURING'
  | 'PLAYING'
  | 'MUTED';

export type ToolExecutionState =
  | 'IDLE'
  | 'VALIDATING'
  | 'EXECUTING'
  | 'VERIFYING'
  | 'SUCCEEDED'
  | 'FAILED';

export interface VoiceSessionSnapshot {
  sessionId: string;
  lifecycleState: SessionLifecycleState;
  conversationState: ConversationState;
  audioEngineState: AudioEngineState;
  toolExecutionState: ToolExecutionState;
  activeTransactionId: string | null;
  continuousMode: boolean;
  lastUtteranceText: string | null;
  isBargeInActive: boolean;
}

export interface TriggerCapability {
  id: string;
  name: string;
  available: boolean;
  requiresUserSetup: boolean;
  description: string;
  setupIntentAction?: string | null;
}

export interface SpeechEngineInfo {
  engineId: string;
  name: string;
  supportsOffline: boolean;
  supportsStreaming: boolean;
  isActive: boolean;
}
