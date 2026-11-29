import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system/legacy';
import { DefaultConfig } from '../constants/DefaultConfig';
import type { AppTarget } from '../types/agentControl';
import type { ThemeId } from '../types/theme';

export type AppPermissionLevel = 'FULL' | 'CONFIRM' | 'BLOCKED';
export type ConfirmationCategory = 'phone' | 'sms' | 'whatsapp' | 'other';
export type CategoryConfirmationOverride = 'GLOBAL' | 'ALWAYS_ASK' | 'AUTO_EXECUTE';

export interface ActionConfirmationOverrides {
  phone: CategoryConfirmationOverride;
  sms: CategoryConfirmationOverride;
  whatsapp: CategoryConfirmationOverride;
  other: CategoryConfirmationOverride;
}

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

export type { ThemeId };

interface SettingsStore {
  themeId: ThemeId;
  config: typeof DefaultConfig;
  hardwareTier: 'LOW' | 'MID' | 'HIGH';
  isDarkMode: boolean;
  isOnboarded: boolean;
  globalOrbEnabled: boolean;
  setupVersion: number;
  setupStep: number;
  selectedInsertionMethod: 'accessibility' | 'ime';
  permissionCheckedAt: Record<string, number>;
  silentMicrophoneMode: boolean;
  micStartSoundEnabled: boolean;
  micStopSoundEnabled: boolean;
  recordingNotificationSoundEnabled: boolean;
  audioFeedbackEnabled: boolean;
  generalNotificationSoundEnabled: boolean;
  cpuThreads: number;
  contextLength: number;
  batterySaverThrottling: boolean;
  appPermissions: AppPermissionsConfig;
  globalActionConfirmationEnabled: boolean;
  actionConfirmationOverrides: ActionConfirmationOverrides;

  updateConfig: (patch: Partial<typeof DefaultConfig>) => void;
  setOnboarded: (isOnboarded: boolean) => void;
  setGlobalOrbEnabled: (enabled: boolean) => void;
  setSetupStep: (step: number) => void;
  setSelectedInsertionMethod: (method: 'accessibility' | 'ime') => void;
  recordPermissionCheck: (capabilityId: string, timestamp?: number) => void;
  setThemeId: (themeId: ThemeId) => void;
  setDarkMode: (isDark: boolean) => void;
  setHardwareTier: (tier: 'LOW' | 'MID' | 'HIGH') => void;
  setSilentMicrophoneMode: (enabled: boolean) => void;
  setMicStartSoundEnabled: (enabled: boolean) => void;
  setMicStopSoundEnabled: (enabled: boolean) => void;
  setRecordingNotificationSoundEnabled: (enabled: boolean) => void;
  setAudioFeedback: (enabled: boolean) => void;
  setGeneralNotificationSoundEnabled: (enabled: boolean) => void;
  setCpuThreads: (threads: number) => void;
  setContextLength: (len: number) => void;
  setBatterySaverThrottling: (enabled: boolean) => void;
  setAppPermission: (app: AppTarget, level: AppPermissionLevel) => void;
  setGlobalActionConfirmationEnabled: (enabled: boolean) => void;
  setActionConfirmationOverride: (
    category: ConfirmationCategory,
    override: CategoryConfirmationOverride
  ) => void;
}

const SETTINGS_KEY = 'local-agent-settings-v1';
const SETTINGS_PERMISSIONS_KEY = 'local-agent-permissions-v1';
const SETTINGS_FILE = `${FileSystem.documentDirectory || ''}local-settings-v1.json`;

let settingsHydrated = false;
let settingsSaveTimer: ReturnType<typeof setTimeout> | null = null;
let lastSavedPermissions: string | null = null;

export const useSettingsStore = create<SettingsStore>((set) => ({
  config: DefaultConfig,
  hardwareTier: 'MID',
  themeId: 'dark',
  isDarkMode: true,
  isOnboarded: false,
  globalOrbEnabled: true,
  setupVersion: 1,
  setupStep: 1,
  selectedInsertionMethod: 'accessibility',
  permissionCheckedAt: {},
  silentMicrophoneMode: false,
  micStartSoundEnabled: false,
  micStopSoundEnabled: false,
  recordingNotificationSoundEnabled: false,
  audioFeedbackEnabled: true,
  generalNotificationSoundEnabled: true,
  cpuThreads: 4,
  contextLength: 1024,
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
  globalActionConfirmationEnabled: true,
  actionConfirmationOverrides: {
    phone: 'GLOBAL',
    sms: 'GLOBAL',
    whatsapp: 'GLOBAL',
    other: 'GLOBAL',
  },

  updateConfig: (patch) =>
    set((state) => ({ config: { ...state.config, ...patch } })),
  setOnboarded: (isOnboarded) => set({ isOnboarded }),
  setGlobalOrbEnabled: (globalOrbEnabled) => set({ globalOrbEnabled }),
  setSetupStep: (setupStep) => set({ setupStep }),
  setSelectedInsertionMethod: (selectedInsertionMethod) => set({ selectedInsertionMethod }),
  recordPermissionCheck: (capabilityId, timestamp = Date.now()) =>
    set((state) => ({
      permissionCheckedAt: {
        ...state.permissionCheckedAt,
        [capabilityId]: timestamp,
      },
    })),
  setThemeId: (themeId) => set({ themeId, isDarkMode: themeId !== 'white_blue' && themeId !== 'light' }),
  setDarkMode: (isDarkMode) => set({ isDarkMode, themeId: isDarkMode ? 'dark' : 'white_blue' }),
  setHardwareTier: (hardwareTier) => set({ hardwareTier }),
  setSilentMicrophoneMode: (silentMicrophoneMode) => set({ silentMicrophoneMode }),
  setMicStartSoundEnabled: (micStartSoundEnabled) => set({ micStartSoundEnabled }),
  setMicStopSoundEnabled: (micStopSoundEnabled) => set({ micStopSoundEnabled }),
  setRecordingNotificationSoundEnabled: (recordingNotificationSoundEnabled) =>
    set({ recordingNotificationSoundEnabled }),
  setAudioFeedback: (audioFeedbackEnabled) => set({ audioFeedbackEnabled }),
  setGeneralNotificationSoundEnabled: (generalNotificationSoundEnabled) =>
    set({ generalNotificationSoundEnabled }),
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
  setGlobalActionConfirmationEnabled: (globalActionConfirmationEnabled) =>
    set({ globalActionConfirmationEnabled }),
  setActionConfirmationOverride: (category, override) =>
    set((state) => ({
      actionConfirmationOverrides: {
        ...state.actionConfirmationOverrides,
        [category]: override,
      },
    })),
}));

// Separates sensitive credentials from general non-sensitive UI settings (AUDIT-DB-006).
// Uses debounced persistence to eliminate Keystore overhead and XML lock contention on rapid toggles.
useSettingsStore.subscribe((state) => {
  if (!settingsHydrated) return;
  if (settingsSaveTimer) clearTimeout(settingsSaveTimer);

  settingsSaveTimer = setTimeout(() => {
    settingsSaveTimer = null;
    const permissionsJson = JSON.stringify(state.appPermissions);
    const generalSnapshot = {
      config: state.config,
      hardwareTier: state.hardwareTier,
      themeId: state.themeId,
      isDarkMode: state.isDarkMode,
      isOnboarded: state.isOnboarded,
      globalOrbEnabled: state.globalOrbEnabled,
      setupVersion: state.setupVersion,
      setupStep: state.setupStep,
      selectedInsertionMethod: state.selectedInsertionMethod,
      permissionCheckedAt: state.permissionCheckedAt,
      silentMicrophoneMode: state.silentMicrophoneMode,
      micStartSoundEnabled: state.micStartSoundEnabled,
      micStopSoundEnabled: state.micStopSoundEnabled,
      recordingNotificationSoundEnabled: state.recordingNotificationSoundEnabled,
      audioFeedbackEnabled: state.audioFeedbackEnabled,
      generalNotificationSoundEnabled: state.generalNotificationSoundEnabled,
      cpuThreads: state.cpuThreads,
      contextLength: state.contextLength,
      batterySaverThrottling: state.batterySaverThrottling,
      globalActionConfirmationEnabled: state.globalActionConfirmationEnabled,
      actionConfirmationOverrides: state.actionConfirmationOverrides,
    };

    // 1. Fast, non-blocking local storage for presentation & runtime preferences
    if (FileSystem.documentDirectory) {
      void FileSystem.writeAsStringAsync(SETTINGS_FILE, JSON.stringify(generalSnapshot)).catch((err) => {
        console.warn('[SettingsStore] Could not write general settings file:', err);
      });
    }

    // 2. Sensitive permissions stored securely in EncryptedSharedPreferences (only if modified)
    if (permissionsJson !== lastSavedPermissions) {
      lastSavedPermissions = permissionsJson;
      void SecureStore.setItemAsync(SETTINGS_PERMISSIONS_KEY, permissionsJson).catch((err) => {
        console.warn('[SettingsStore] Could not save sensitive permissions:', err);
      });
    }

    // 3. Backward-compatible combined snapshot for legacy migration
    const fullSnapshot = { ...generalSnapshot, appPermissions: state.appPermissions };
    void SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(fullSnapshot)).catch((error) => {
      console.warn('[SettingsStore] Could not save encrypted settings fallback:', error);
    });
  }, 150);
});

export const settingsHydration = (async () => {
  try {
    let generalData: Partial<SettingsStore> = {};
    let permissionsData: Partial<AppPermissionsConfig> | null = null;

    // Check fast local settings file first
    if (FileSystem.documentDirectory) {
      const info = await FileSystem.getInfoAsync(SETTINGS_FILE);
      if (info.exists) {
        try {
          const content = await FileSystem.readAsStringAsync(SETTINGS_FILE);
          if (content) generalData = JSON.parse(content) as Partial<SettingsStore>;
        } catch {
          // Fallback to SecureStore
        }
      }
    }

    // Check sensitive permissions in SecureStore
    const storedPermissions = await SecureStore.getItemAsync(SETTINGS_PERMISSIONS_KEY);
    if (storedPermissions) {
      try {
        permissionsData = JSON.parse(storedPermissions) as Partial<AppPermissionsConfig>;
      } catch {
        // Ignore parse error
      }
    }

    // Fallback to legacy combined SecureStore if needed
    if (Object.keys(generalData).length === 0 || !permissionsData) {
      const stored = await SecureStore.getItemAsync(SETTINGS_KEY);
      if (stored) {
        try {
          const parsed = JSON.parse(stored) as Partial<SettingsStore>;
          if (Object.keys(generalData).length === 0) generalData = parsed;
          if (!permissionsData && parsed.appPermissions) permissionsData = parsed.appPermissions;
        } catch (error) {
          console.warn('[SettingsStore] Saved legacy settings could not be read:', error);
        }
      }
    }

    useSettingsStore.setState((current) => ({
      ...current,
      ...generalData,
      themeId: generalData.themeId || (generalData.isDarkMode === false ? 'light' : 'dark'),
      silentMicrophoneMode:
        typeof generalData.silentMicrophoneMode === 'boolean'
          ? generalData.silentMicrophoneMode
          : current.silentMicrophoneMode,
      micStartSoundEnabled:
        typeof generalData.micStartSoundEnabled === 'boolean'
          ? generalData.micStartSoundEnabled
          : current.micStartSoundEnabled,
      micStopSoundEnabled:
        typeof generalData.micStopSoundEnabled === 'boolean'
          ? generalData.micStopSoundEnabled
          : current.micStopSoundEnabled,
      recordingNotificationSoundEnabled:
        typeof generalData.recordingNotificationSoundEnabled === 'boolean'
          ? generalData.recordingNotificationSoundEnabled
          : current.recordingNotificationSoundEnabled,
      audioFeedbackEnabled:
        typeof generalData.audioFeedbackEnabled === 'boolean'
          ? generalData.audioFeedbackEnabled
          : current.audioFeedbackEnabled,
      generalNotificationSoundEnabled:
        typeof generalData.generalNotificationSoundEnabled === 'boolean'
          ? generalData.generalNotificationSoundEnabled
          : current.generalNotificationSoundEnabled,
      config: { ...current.config, ...generalData.config },
      appPermissions: permissionsData
        ? { ...current.appPermissions, ...permissionsData }
        : current.appPermissions,
      globalActionConfirmationEnabled:
        typeof generalData.globalActionConfirmationEnabled === 'boolean'
          ? generalData.globalActionConfirmationEnabled
          : current.globalActionConfirmationEnabled,
      actionConfirmationOverrides: generalData.actionConfirmationOverrides
        ? { ...current.actionConfirmationOverrides, ...generalData.actionConfirmationOverrides }
        : current.actionConfirmationOverrides,
    }));
  } catch (error) {
    console.warn('[SettingsStore] Settings hydration warning:', error);
  } finally {
    settingsHydrated = true;
  }
})();

