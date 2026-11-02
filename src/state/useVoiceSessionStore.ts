import { create } from 'zustand';
import type { ConversationStatus, VoiceSessionState, WakeHealthState, WakeTelemetry } from '../types/voice';
import type { ToolInvocationRecord } from '../types/tools';

interface VoiceSessionStore extends VoiceSessionState {
  recentToolInvocations: ToolInvocationRecord[];
  isSimulationMode: boolean;
  currentSpokenSentence: string;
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

export const useVoiceSessionStore = create<VoiceSessionStore>((set) => ({
  status: 'IDLE',
  partialTranscript: '',
  streamingResponse: '',
  currentSpokenSentence: '',
  activeToolName: null,
  error: null,
  wakeHealth: 'UNHEALTHY',
  wakeTelemetry: null,
  recentToolInvocations: [],
  isSimulationMode: false,

  setStatus: (status) => set({ status }),
  setPartialTranscript: (partialTranscript) => set({ partialTranscript }),
  appendStreamingResponse: (token) =>
    set((state) => ({ streamingResponse: state.streamingResponse + token })),
  setStreamingResponse: (streamingResponse) => set({ streamingResponse }),
  resetStreamingResponse: () => set({ streamingResponse: '', currentSpokenSentence: '' }),
  setCurrentSpokenSentence: (currentSpokenSentence) => set({ currentSpokenSentence }),
  setActiveTool: (activeToolName) => set({ activeToolName }),
  addToolInvocation: (inv) =>
    set((state) => ({ recentToolInvocations: [inv, ...state.recentToolInvocations] })),
  setError: (error) => set({ error, status: error ? 'ERROR' : 'IDLE' }),
  setSimulationMode: (isSimulationMode) => set({ isSimulationMode }),
  setWakeHealth: (wakeHealth) => set({ wakeHealth }),
  setWakeTelemetry: (wakeTelemetry) => set({ wakeTelemetry }),
  resetSession: () =>
    set({
      status: 'IDLE',
      partialTranscript: '',
      streamingResponse: '',
      activeToolName: null,
      error: null,
      wakeTelemetry: null,
    }),
}));
