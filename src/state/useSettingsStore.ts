import { create } from 'zustand';
import { DefaultConfig } from '../constants/DefaultConfig';

interface SettingsStore {
  config: typeof DefaultConfig;
  hardwareTier: 'LOW' | 'MID' | 'HIGH';
  isDarkMode: boolean;
  updateConfig: (patch: Partial<typeof DefaultConfig>) => void;
}

export const useSettingsStore = create<SettingsStore>((set) => ({
  config: DefaultConfig,
  hardwareTier: 'MID',
  isDarkMode: true,

  updateConfig: (patch) =>
    set((state) => ({ config: { ...state.config, ...patch } })),
}));
