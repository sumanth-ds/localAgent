export type ConversationStatus =
  | 'IDLE'
  | 'WAKE_DETECTED'
  | 'LISTENING'
  | 'TRANSCRIBING'
  | 'THINKING'
  | 'EXECUTING_TOOL'
  | 'SPEAKING'
  | 'ERROR';

export interface VoiceSessionState {
  status: ConversationStatus;
  partialTranscript: string;
  streamingResponse: string;
  activeToolName: string | null;
  error: string | null;
}
