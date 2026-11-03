import { create } from 'zustand';

export type EnginePreference = 'automatic' | 'android' | 'sherpa-onnx';
export type PerformanceProfile = 'battery' | 'balanced' | 'quality';

export interface SpeechPreferences {
  enginePreference: EnginePreference;
  language: string;
  offlineOnly: boolean;
  performanceProfile: PerformanceProfile;
  selectedModelId?: string;
}

interface SpeechPreferencesStore {
  preferences: SpeechPreferences;
  setPreferences: (partial: Partial<SpeechPreferences>) => void;
}

const DEFAULT_PREFERENCES: SpeechPreferences = {
  enginePreference: 'automatic',
  language: 'en-IN',
  offlineOnly: false,
  performanceProfile: 'balanced',
};

export const useSpeechPreferencesStore = create<SpeechPreferencesStore>((set) => ({
  preferences: DEFAULT_PREFERENCES,
  setPreferences: (partial) =>
    set((state) => ({ preferences: { ...state.preferences, ...partial } })),
}));
