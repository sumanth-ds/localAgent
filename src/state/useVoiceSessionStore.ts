import { create } from 'zustand';
import type { ConversationStatus, VoiceSessionState, WakeHealthState, WakeTelemetry } from '../types/voice';
import type { ToolInvocationRecord } from '../types/tools';
import { type VoiceState, type VoiceEvent, voiceReducer } from '../types/voiceSessionState';
import { DatabaseClient } from '../engine/storage/DatabaseClient';

interface VoiceSessionStore extends VoiceSessionState {
  voiceState: VoiceState;
  recentToolInvocations: ToolInvocationRecord[];
  isSimulationMode: boolean;
  currentSpokenSentence: string;
  setVoiceState: (voiceState: VoiceState) => void;
  dispatchVoiceEvent: (event: VoiceEvent) => void;
  setStatus: (status: ConversationStatus) => void;
  setPartialTranscript: (text: string) => void;
  appendStreamingResponse: (token: string) => void;
  setStreamingResponse: (text: string) => void;
  resetStreamingResponse: () => void;
  setCurrentSpokenSentence: (sentence: string) => void;
  setActiveTool: (name: string | null) => void;
  addToolInvocation: (inv: ToolInvocationRecord) => void;
  setError: (err: string | null) => void;
  setSimulationMode: (sim: boolean) => void;
  setWakeHealth: (health: WakeHealthState) => void;
  setWakeTelemetry: (telemetry: WakeTelemetry | null) => void;
  resetSession: () => void;
}

const mapVoiceStateToStatus = (vs: VoiceState): ConversationStatus => {
  switch (vs.status) {
    case 'idle':
      return 'IDLE';
    case 'attention':
    case 'listening':
    case 'endpointing':
    case 'follow_up':
      return 'LISTENING';
    case 'thinking':
      return 'THINKING';
    case 'speaking':
      return 'SPEAKING';
    case 'interrupted':
      return 'INTERRUPTED';
    case 'error':
      return 'ERROR';
    default:
      return 'IDLE';
  }
};

export const useVoiceSessionStore = create<VoiceSessionStore>((set, get) => ({
  voiceState: { status: 'idle' },
  status: 'IDLE',
  partialTranscript: '',
  streamingResponse: '',
  currentSpokenSentence: '',
  activeToolName: null,
  error: null,
  wakeHealth: 'MIC_OK',
  wakeTelemetry: null,
  recentToolInvocations: [],
  isSimulationMode: false,

  setVoiceState: (voiceState) => {
    const status = mapVoiceStateToStatus(voiceState);
    let transcript = get().partialTranscript;
    let streaming = get().streamingResponse;
    let err = get().error;

    if (voiceState.status === 'listening') {
      transcript = voiceState.transcript;
      streaming = voiceState.transcript;
      err = null;
    } else if (voiceState.status === 'attention') {
      // Fresh attention cue: clear the previous turn's transcript.
      transcript = '';
      streaming = '';
      err = null;
    } else if (voiceState.status === 'endpointing') {
      transcript = voiceState.transcript;
      streaming = voiceState.transcript;
      err = null;
    } else if (voiceState.status === 'thinking') {
      transcript = voiceState.transcript;
      streaming = voiceState.transcript;
      err = null;
    } else if (voiceState.status === 'speaking') {
      streaming = voiceState.responseText;
      err = null;
    } else if (voiceState.status === 'error') {
      err = voiceState.message;
    } else if (voiceState.status === 'idle') {
      transcript = '';
      streaming = '';
      err = null;
    }

    set({
      voiceState,
      status,
      partialTranscript: transcript,
      streamingResponse: streaming,
      error: err,
    });
  },

  dispatchVoiceEvent: (event) => {
    const nextState = voiceReducer(get().voiceState, event);
    get().setVoiceState(nextState);
  },

  setStatus: (status) => {
    const currentVs = get().voiceState;
    let nextVs: VoiceState = currentVs;

    switch (status) {
      case 'IDLE':
      case 'COOLDOWN':
        nextVs = { status: 'idle' };
        break;
      case 'LISTENING':
      case 'TRANSCRIBING':
      case 'WAKE_DETECTED':
        nextVs = {
          status: 'listening',
          sessionId: 'sessionId' in currentVs && currentVs.sessionId ? currentVs.sessionId : `session-${Date.now()}`,
          transcript: get().partialTranscript || get().streamingResponse || '',
          isFinal: false,
        };
        break;
      case 'THINKING':
      case 'EXECUTING_TOOL':
        nextVs = {
          status: 'thinking',
          sessionId: 'sessionId' in currentVs && currentVs.sessionId ? currentVs.sessionId : `session-${Date.now()}`,
          transcript: get().streamingResponse || get().partialTranscript || '',
          requestId: `req-${Date.now()}`,
        };
        break;
      case 'SPEAKING':
        nextVs = {
          status: 'speaking',
          sessionId: 'sessionId' in currentVs && currentVs.sessionId ? currentVs.sessionId : `session-${Date.now()}`,
          responseText: get().streamingResponse || get().currentSpokenSentence || '',
          requestId: `req-${Date.now()}`,
          ttsStartedAt: Date.now(),
        };
        break;
      case 'INTERRUPTED':
        nextVs = {
          status: 'interrupted',
          sessionId: 'sessionId' in currentVs && currentVs.sessionId ? currentVs.sessionId : `session-${Date.now()}`,
          interruptedFrom: currentVs.status === 'thinking' ? 'thinking' : 'speaking',
          reason: 'user_speech',
        };
        break;
      case 'ERROR':
        nextVs = {
          status: 'error',
          code: 'GENERIC_ERROR',
          message: get().error || 'An error occurred',
          recoverable: true,
        };
        break;
    }

    set({ status, voiceState: nextVs });
  },

  setPartialTranscript: (partialTranscript) => {
    const vs = get().voiceState;
    if (vs.status === 'listening') {
      set({
        partialTranscript,
        voiceState: { ...vs, transcript: partialTranscript },
      });
    } else {
      set({ partialTranscript });
    }
  },

  appendStreamingResponse: (token) =>
    set((state) => {
      const nextStreaming = state.streamingResponse + token;
      let nextVs = state.voiceState;
      if (nextVs.status === 'speaking') {
        nextVs = { ...nextVs, responseText: nextStreaming };
      }
      return { streamingResponse: nextStreaming, voiceState: nextVs };
    }),

  setStreamingResponse: (streamingResponse) =>
    set((state) => {
      let nextVs = state.voiceState;
      if (nextVs.status === 'speaking') {
        nextVs = { ...nextVs, responseText: streamingResponse };
      } else if (nextVs.status === 'listening' || nextVs.status === 'thinking') {
        nextVs = { ...nextVs, transcript: streamingResponse };
      }
      return { streamingResponse, voiceState: nextVs };
    }),

  resetStreamingResponse: () => set({ streamingResponse: '', currentSpokenSentence: '' }),
  setCurrentSpokenSentence: (currentSpokenSentence) => set({ currentSpokenSentence }),
  setActiveTool: (activeToolName) => set({ activeToolName }),
  addToolInvocation: (inv) => {
    void DatabaseClient.getInstance().logToolExecution(inv).catch((err) => {
      console.warn('[useVoiceSessionStore] Could not persist tool execution to database:', err);
    });
    set((state) => ({ recentToolInvocations: [inv, ...state.recentToolInvocations] }));
  },
  setError: (error) => {
    if (error) {
      set({
        error,
        status: 'ERROR',
        voiceState: {
          status: 'error',
          code: 'GENERIC_ERROR',
          message: error,
          recoverable: true,
        },
      });
    } else {
      set({
        error: null,
        status: 'IDLE',
        voiceState: { status: 'idle' },
      });
    }
  },
  setSimulationMode: (isSimulationMode) => set({ isSimulationMode }),
  setWakeHealth: (wakeHealth) => set({ wakeHealth }),
  setWakeTelemetry: (wakeTelemetry) => set({ wakeTelemetry }),
  resetSession: () =>
    set({
      voiceState: { status: 'idle' },
      status: 'IDLE',
      partialTranscript: '',
      streamingResponse: '',
      activeToolName: null,
      error: null,
      wakeTelemetry: null,
    }),
}));
