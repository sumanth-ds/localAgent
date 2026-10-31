import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { BiometricSecurityService } from '../engine/security/BiometricSecurityService';
import type { BiometricAvailabilityResult } from '../../modules/expo-agent-tools/src/ExpoAgentTools.types';

const BIOMETRIC_CONFIG_KEY = 'local-agent-biometric-config-v1';

export interface BiometricConfig {
  appLockEnabled: boolean;
  deviceCredentialFallbackAllowed: boolean;
  hideInAppSwitcher: boolean;
  autoLockTimeoutMs: number; // 0 = Immediately, 30000 = 30s, 60000 = 1m, 300000 = 5m, 900000 = 15m
  requireAuthForSensitiveActions: boolean;
}

interface BiometricAuthState {
  // Settings
  appLockEnabled: boolean;
  deviceCredentialFallbackAllowed: boolean;
  hideInAppSwitcher: boolean;
  autoLockTimeoutMs: number;
  requireAuthForSensitiveActions: boolean;

  // Runtime state
  isHydrated: boolean;
  isLocked: boolean;
  lastUnlockedTimestamp: number | null;
  lastBackgroundTimestamp: number | null;
  availability: BiometricAvailabilityResult | null;
  isAuthenticating: boolean;
  authError: string | null;
  enrollmentChangedDetected: boolean;

  // Actions
  initialize: () => Promise<void>;
  unlock: () => Promise<boolean>;
  lock: (reason?: string) => void;
  authenticateSensitiveAction: (actionDescription: string) => Promise<boolean>;
  onAppStateChange: (nextState: string) => Promise<void>;
  setAppLockEnabled: (enabled: boolean) => Promise<boolean>;
  setDeviceCredentialFallbackAllowed: (allowed: boolean) => Promise<void>;
  setHideInAppSwitcher: (enabled: boolean) => Promise<void>;
  setAutoLockTimeoutMs: (timeoutMs: number) => Promise<void>;
  setRequireAuthForSensitiveActions: (required: boolean) => Promise<void>;
  dismissEnrollmentWarning: () => void;
}

const defaultConfig: BiometricConfig = {
  appLockEnabled: false,
  deviceCredentialFallbackAllowed: false,
  hideInAppSwitcher: true,
  autoLockTimeoutMs: 0, // Immediately upon backgrounding
  requireAuthForSensitiveActions: true,
};

const service = BiometricSecurityService.getInstance();

export const useBiometricAuthStore = create<BiometricAuthState>((set, get) => ({
  ...defaultConfig,
  isHydrated: false,
  isLocked: false,
  lastUnlockedTimestamp: null,
  lastBackgroundTimestamp: null,
  availability: null,
  isAuthenticating: false,
  authError: null,
  enrollmentChangedDetected: false,

  initialize: async () => {
    try {
      const availability = await service.checkAvailability();
      const rawStored = await SecureStore.getItemAsync(BIOMETRIC_CONFIG_KEY);
      const storedConfig: Partial<BiometricConfig> = rawStored ? JSON.parse(rawStored) : {};
      const config: BiometricConfig = { ...defaultConfig, ...storedConfig };

      const enrollmentChanged = service.isKeyInvalidated();
      const initialLocked = config.appLockEnabled;

      if (config.hideInAppSwitcher) {
        service.setAppSwitcherProtection(true);
      }

      service.setAppLocked(initialLocked);

      set({
        ...config,
        availability,
        isHydrated: true,
        isLocked: initialLocked,
        enrollmentChangedDetected: enrollmentChanged,
      });

      // If app lock is active on cold start, trigger native prompt immediately
      if (initialLocked) {
        get().unlock();
      }
    } catch (e) {
      console.warn('[BiometricStore] Error during initialization:', e);
      set({ isHydrated: true });
    }
  },

  unlock: async () => {
    const { isAuthenticating, deviceCredentialFallbackAllowed } = get();
    if (isAuthenticating) return false;

    set({ isAuthenticating: true, authError: null });

    try {
      const res = await service.authenticate({
        title: 'Unlock Assistant',
        subtitle: 'Biometric verification required',
        description: 'Verify your fingerprint or face to access private data',
        allowDeviceCredentialFallback: deviceCredentialFallbackAllowed,
      });

      if (res.success) {
        service.setAppLocked(false);
        set({
          isLocked: false,
          isAuthenticating: false,
          lastUnlockedTimestamp: Date.now(),
          authError: null,
          enrollmentChangedDetected: false,
        });
        return true;
      } else {
        const errorMsg =
          res.error === 'lockout'
            ? 'Too many failed attempts. Biometrics temporarily locked.'
            : res.error === 'lockout_permanent'
            ? 'Biometrics locked. Enter device PIN or password.'
            : res.error === 'canceled'
            ? 'Authentication was canceled.'
            : res.message || 'Authentication failed.';

        set({
          isAuthenticating: false,
          authError: errorMsg,
        });
        return false;
      }
    } catch (e) {
      set({
        isAuthenticating: false,
        authError: e instanceof Error ? e.message : 'Authentication encountered an error',
      });
      return false;
    }
  },

  lock: (reason?: string) => {
    if (!get().appLockEnabled) return;
    service.setAppLocked(true);
    set({
      isLocked: true,
      lastUnlockedTimestamp: null,
      authError: reason || null,
    });
  },

  authenticateSensitiveAction: async (actionDescription: string) => {
    const { appLockEnabled, requireAuthForSensitiveActions, deviceCredentialFallbackAllowed } = get();
    if (!appLockEnabled || !requireAuthForSensitiveActions) return true;

    try {
      const res = await service.authenticate({
        title: 'Confirm Identity',
        subtitle: `Verify to ${actionDescription}`,
        description: 'Sensitive security verification',
        allowDeviceCredentialFallback: deviceCredentialFallbackAllowed,
      });
      return res.success;
    } catch {
      return false;
    }
  },

  onAppStateChange: async (nextState: string) => {
    const { appLockEnabled, autoLockTimeoutMs, lastBackgroundTimestamp, isLocked } = get();
    if (!appLockEnabled) return;

    if (nextState === 'background' || nextState === 'inactive') {
      const now = Date.now();
      set({ lastBackgroundTimestamp: now });

      if (autoLockTimeoutMs === 0 && !isLocked) {
        // Immediate lock
        service.setAppLocked(true);
        set({ isLocked: true });
      }
    } else if (nextState === 'active') {
      if (lastBackgroundTimestamp && !isLocked) {
        const elapsed = Date.now() - lastBackgroundTimestamp;
        if (elapsed >= autoLockTimeoutMs) {
          service.setAppLocked(true);
          set({ isLocked: true, lastBackgroundTimestamp: null });
          get().unlock();
        } else {
          set({ lastBackgroundTimestamp: null });
        }
      } else if (isLocked) {
        get().unlock();
      }
    }
  },

  setAppLockEnabled: async (enabled: boolean) => {
    if (enabled) {
      // Must verify biometric before enabling app lock
      const auth = await service.authenticate({
        title: 'Enable App Lock',
        subtitle: 'Authenticate to enable biometric protection',
        description: 'Confirm identity with fingerprint or face',
        allowDeviceCredentialFallback: get().deviceCredentialFallbackAllowed,
      });

      if (!auth.success) {
        return false;
      }
    }

    const nextConfig: BiometricConfig = {
      appLockEnabled: enabled,
      deviceCredentialFallbackAllowed: get().deviceCredentialFallbackAllowed,
      hideInAppSwitcher: get().hideInAppSwitcher,
      autoLockTimeoutMs: get().autoLockTimeoutMs,
      requireAuthForSensitiveActions: get().requireAuthForSensitiveActions,
    };

    await SecureStore.setItemAsync(BIOMETRIC_CONFIG_KEY, JSON.stringify(nextConfig));
    service.setAppLocked(false);
    set({ appLockEnabled: enabled, isLocked: false });
    return true;
  },

  setDeviceCredentialFallbackAllowed: async (allowed: boolean) => {
    const nextConfig: BiometricConfig = {
      appLockEnabled: get().appLockEnabled,
      deviceCredentialFallbackAllowed: allowed,
      hideInAppSwitcher: get().hideInAppSwitcher,
      autoLockTimeoutMs: get().autoLockTimeoutMs,
      requireAuthForSensitiveActions: get().requireAuthForSensitiveActions,
    };
    await SecureStore.setItemAsync(BIOMETRIC_CONFIG_KEY, JSON.stringify(nextConfig));
    set({ deviceCredentialFallbackAllowed: allowed });
  },

  setHideInAppSwitcher: async (enabled: boolean) => {
    const nextConfig: BiometricConfig = {
      appLockEnabled: get().appLockEnabled,
      deviceCredentialFallbackAllowed: get().deviceCredentialFallbackAllowed,
      hideInAppSwitcher: enabled,
      autoLockTimeoutMs: get().autoLockTimeoutMs,
      requireAuthForSensitiveActions: get().requireAuthForSensitiveActions,
    };
    await SecureStore.setItemAsync(BIOMETRIC_CONFIG_KEY, JSON.stringify(nextConfig));
    service.setAppSwitcherProtection(enabled);
    set({ hideInAppSwitcher: enabled });
  },

  setAutoLockTimeoutMs: async (timeoutMs: number) => {
    const nextConfig: BiometricConfig = {
      appLockEnabled: get().appLockEnabled,
      deviceCredentialFallbackAllowed: get().deviceCredentialFallbackAllowed,
      hideInAppSwitcher: get().hideInAppSwitcher,
      autoLockTimeoutMs: timeoutMs,
      requireAuthForSensitiveActions: get().requireAuthForSensitiveActions,
    };
    await SecureStore.setItemAsync(BIOMETRIC_CONFIG_KEY, JSON.stringify(nextConfig));
    set({ autoLockTimeoutMs: timeoutMs });
  },

  setRequireAuthForSensitiveActions: async (required: boolean) => {
    const nextConfig: BiometricConfig = {
      appLockEnabled: get().appLockEnabled,
      deviceCredentialFallbackAllowed: get().deviceCredentialFallbackAllowed,
      hideInAppSwitcher: get().hideInAppSwitcher,
      autoLockTimeoutMs: get().autoLockTimeoutMs,
      requireAuthForSensitiveActions: required,
    };
    await SecureStore.setItemAsync(BIOMETRIC_CONFIG_KEY, JSON.stringify(nextConfig));
    set({ requireAuthForSensitiveActions: required });
  },

  dismissEnrollmentWarning: () => {
    service.resetKeystoreKey();
    set({ enrollmentChangedDetected: false });
  },
}));
