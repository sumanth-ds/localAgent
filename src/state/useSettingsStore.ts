import { create } from 'zustand';
import { DefaultConfig } from '../constants/DefaultConfig';

interface SettingsStore {
  config: typeof DefaultConfig;
  hardwareTier: 'LOW' | 'MID' | 'HIGH';
  isDarkMode: boolean;
  isOnboarded: boolean;
  updateConfig: (patch: Partial<typeof DefaultConfig>) => void;
  setOnboarded: (isOnboarded: boolean) => void;
}

export const useSettingsStore = create<SettingsStore>((set) => ({
  config: DefaultConfig,
  hardwareTier: 'MID',
  isDarkMode: true,
  isOnboarded: true, // Default to true for development, set to false to test onboarding flow

  updateConfig: (patch) =>
    set((state) => ({ config: { ...state.config, ...patch } })),
  setOnboarded: (isOnboarded) => set({ isOnboarded }),
}));
