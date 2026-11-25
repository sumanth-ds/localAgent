export type ConversationStatus =
  | 'IDLE'
  | 'ALWAYS_ON'
  | 'WAKE_CANDIDATE'
  | 'VERIFYING'
  | 'WAKE_DETECTED'
  | 'LISTENING'
  | 'TRANSCRIBING'
  | 'THINKING'
  | 'EXECUTING_TOOL'
  | 'SPEAKING'
  | 'INTERRUPTED'
  | 'COOLDOWN'
  | 'ERROR';

export type WakeHealthState =
  | 'MIC_OK'
  | 'AUDIO_PIPELINE_OK'
  | 'VAD_OK'
  | 'KWS_OK'
  | 'VERIFIER_OK'
  | 'UNHEALTHY';

export interface WakeTelemetry {
  latencyMs: number;
  noiseProfile: 'QUIET' | 'NORMAL' | 'NOISY' | 'VERY_NOISY' | string;
  energyLevel: 'NORMAL' | 'LOW_ENERGY' | 'VERY_LOW_ENERGY' | string;
  confidence: number;
}

export interface VoiceSessionState {
  status: ConversationStatus;
  partialTranscript: string;
  streamingResponse: string;
  activeToolName: string | null;
  error: string | null;
  wakeHealth?: WakeHealthState;
  wakeTelemetry?: WakeTelemetry | null;
}

export type STTState = 'IDLE' | 'STARTING' | 'LISTENING' | 'RECORDING' | 'PROCESSING' | 'ERROR';

export interface STTCallbacks {
  onStateChange?: (state: STTState) => void;
  onPartialResult?: (partialText: string, listeningSessionId?: string) => void;
  onFinalResult?: (finalText: string, listeningSessionId?: string) => void;
  onError?: (error: string, listeningSessionId?: string) => void;
  onSpeechStarted?: (listeningSessionId?: string) => void;
  onSpeechEnded?: (listeningSessionId?: string) => void;
  onAssistantSpeaking?: () => void;
  onAssistantSpeechEnded?: () => void;
}
