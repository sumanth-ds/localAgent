import { create } from 'zustand';
import { DefaultConfig } from '../constants/DefaultConfig';

interface SettingsStore {
  config: typeof DefaultConfig;
  hardwareTier: 'LOW' | 'MID' | 'HIGH';
  isDarkMode: boolean;
  isOnboarded: boolean;
  audioFeedbackEnabled: boolean;
  cpuThreads: number;
  contextLength: number;
  batterySaverThrottling: boolean;

  updateConfig: (patch: Partial<typeof DefaultConfig>) => void;
  setOnboarded: (isOnboarded: boolean) => void;
  setDarkMode: (isDark: boolean) => void;
  setHardwareTier: (tier: 'LOW' | 'MID' | 'HIGH') => void;
  setAudioFeedback: (enabled: boolean) => void;
  setCpuThreads: (threads: number) => void;
  setContextLength: (len: number) => void;
  setBatterySaverThrottling: (enabled: boolean) => void;
}

export const useSettingsStore = create<SettingsStore>((set) => ({
  config: DefaultConfig,
  hardwareTier: 'MID',
  isDarkMode: true,
  isOnboarded: true,
  audioFeedbackEnabled: true,
  cpuThreads: 4,
  contextLength: 2048,
  batterySaverThrottling: true,

  updateConfig: (patch) =>
    set((state) => ({ config: { ...state.config, ...patch } })),
  setOnboarded: (isOnboarded) => set({ isOnboarded }),
  setDarkMode: (isDarkMode) => set({ isDarkMode }),
  setHardwareTier: (hardwareTier) => set({ hardwareTier }),
  setAudioFeedback: (audioFeedbackEnabled) => set({ audioFeedbackEnabled }),
  setCpuThreads: (cpuThreads) => set({ cpuThreads }),
  setContextLength: (contextLength) => set({ contextLength }),
  setBatterySaverThrottling: (batterySaverThrottling) => set({ batterySaverThrottling }),
}));
