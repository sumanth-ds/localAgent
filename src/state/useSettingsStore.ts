import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { DefaultConfig } from '../constants/DefaultConfig';
import type { AppTarget } from '../types/agentControl';

export type AppPermissionLevel = 'FULL' | 'CONFIRM' | 'BLOCKED';

export interface AppPermissionsConfig {
  whatsapp: AppPermissionLevel;
  phone: AppPermissionLevel;
  sms: AppPermissionLevel;
  telegram: AppPermissionLevel;
  youtube: AppPermissionLevel;
  google: AppPermissionLevel;
  maps: AppPermissionLevel;
  system: AppPermissionLevel;
  music: AppPermissionLevel;
  browser: AppPermissionLevel;
}

export type ThemeId = 'white_blue' | 'navy_silver' | 'teal_silver' | 'dark' | 'light';

interface SettingsStore {
  themeId: ThemeId;
  config: typeof DefaultConfig;
  hardwareTier: 'LOW' | 'MID' | 'HIGH';
  isDarkMode: boolean;
  isOnboarded: boolean;
  audioFeedbackEnabled: boolean;
  cpuThreads: number;
  contextLength: number;
  batterySaverThrottling: boolean;
  appPermissions: AppPermissionsConfig;

  updateConfig: (patch: Partial<typeof DefaultConfig>) => void;
  setOnboarded: (isOnboarded: boolean) => void;
  setThemeId: (themeId: ThemeId) => void;
  setDarkMode: (isDark: boolean) => void;
  setHardwareTier: (tier: 'LOW' | 'MID' | 'HIGH') => void;
  setAudioFeedback: (enabled: boolean) => void;
  setCpuThreads: (threads: number) => void;
  setContextLength: (len: number) => void;
  setBatterySaverThrottling: (enabled: boolean) => void;
  setAppPermission: (app: AppTarget, level: AppPermissionLevel) => void;
}

const SETTINGS_KEY = 'local-agent-settings-v1';
let settingsHydrated = false;

export const useSettingsStore = create<SettingsStore>((set) => ({
  config: DefaultConfig,
  hardwareTier: 'MID',
  themeId: 'dark',
  isDarkMode: true,
  isOnboarded: true,
  audioFeedbackEnabled: true,
  cpuThreads: 4,
  contextLength: 2048,
  batterySaverThrottling: true,
  appPermissions: {
    whatsapp: 'CONFIRM',
    phone: 'CONFIRM',
    sms: 'CONFIRM',
    telegram: 'CONFIRM',
    youtube: 'FULL',
    google: 'FULL',
    maps: 'FULL',
    system: 'CONFIRM',
    music: 'FULL',
    browser: 'FULL',
  },

  updateConfig: (patch) =>
    set((state) => ({ config: { ...state.config, ...patch } })),
  setOnboarded: (isOnboarded) => set({ isOnboarded }),
  setThemeId: (themeId) => set({ themeId, isDarkMode: themeId !== 'white_blue' && themeId !== 'light' }),
  setDarkMode: (isDarkMode) => set({ isDarkMode, themeId: isDarkMode ? 'dark' : 'white_blue' }),
  setHardwareTier: (hardwareTier) => set({ hardwareTier }),
  setAudioFeedback: (audioFeedbackEnabled) => set({ audioFeedbackEnabled }),
  setCpuThreads: (cpuThreads) => set({ cpuThreads }),
  setContextLength: (contextLength) => set({ contextLength }),
  setBatterySaverThrottling: (batterySaverThrottling) => set({ batterySaverThrottling }),
  setAppPermission: (app, level) =>
    set((state) => ({
      appPermissions: {
        ...state.appPermissions,
        [app]: level,
      },
    })),
}));

// Settings include permission choices and privacy preferences, so persist them
// in the OS encrypted key store instead of losing them on every app restart.
useSettingsStore.subscribe((state) => {
  if (!settingsHydrated) return;
  const snapshot = {
    config: state.config,
    hardwareTier: state.hardwareTier,
    themeId: state.themeId,
    isDarkMode: state.isDarkMode,
    isOnboarded: state.isOnboarded,
    audioFeedbackEnabled: state.audioFeedbackEnabled,
    cpuThreads: state.cpuThreads,
    contextLength: state.contextLength,
    batterySaverThrottling: state.batterySaverThrottling,
    appPermissions: state.appPermissions,
  };
  void SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(snapshot)).catch((error) => {
    console.warn('[SettingsStore] Could not save encrypted settings:', error);
  });
});

export const settingsHydration = SecureStore.getItemAsync(SETTINGS_KEY).then((stored) => {
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as Partial<SettingsStore>;
      useSettingsStore.setState((current) => ({
        ...current,
        ...parsed,
        themeId: parsed.themeId || (parsed.isDarkMode === false ? 'light' : 'dark'),
        config: { ...current.config, ...parsed.config },
        appPermissions: { ...current.appPermissions, ...parsed.appPermissions },
      }));
    } catch (error) {
      console.warn('[SettingsStore] Saved settings could not be read:', error);
    }
  }
}).catch((error) => {
  console.warn('[SettingsStore] Encrypted settings are unavailable:', error);
}).finally(() => {
  settingsHydrated = true;
});
