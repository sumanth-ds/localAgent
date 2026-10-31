import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import type {
  BiometricAvailabilityResult,
  BiometricAuthResult,
  KeystoreEncryptionResult,
  KeystoreDecryptionResult,
} from '../../../modules/expo-agent-tools/src/ExpoAgentTools.types';

export class BiometricSecurityService {
  private static instance: BiometricSecurityService;

  private constructor() {}

  static getInstance(): BiometricSecurityService {
    if (!BiometricSecurityService.instance) {
      BiometricSecurityService.instance = new BiometricSecurityService();
    }
    return BiometricSecurityService.instance;
  }

  async checkAvailability(): Promise<BiometricAvailabilityResult> {
    if (!ExpoAgentTools?.canAuthenticate) {
      return {
        status: 'no_hardware',
        deviceCredentialAllowed: false,
        supportedTypes: [],
        isHardwareAvailable: false,
        hasEnrolledBiometrics: false,
        isHardwareBacked: false,
      };
    }
    try {
      const jsonStr = await ExpoAgentTools.canAuthenticate();
      return JSON.parse(jsonStr) as BiometricAvailabilityResult;
    } catch (e) {
      console.warn('[BiometricSecurity] Failed to check availability:', e);
      return {
        status: 'unknown',
        deviceCredentialAllowed: false,
        supportedTypes: [],
        isHardwareAvailable: false,
        hasEnrolledBiometrics: false,
        isHardwareBacked: false,
      };
    }
  }

  async authenticate(options?: {
    title?: string;
    subtitle?: string;
    description?: string;
    allowDeviceCredentialFallback?: boolean;
  }): Promise<BiometricAuthResult> {
    if (!ExpoAgentTools?.authenticate) {
      return {
        success: false,
        error: 'hardware_unavailable',
        message: 'Native biometric module unavailable',
      };
    }

    try {
      const params = JSON.stringify({
        title: options?.title || 'Unlock Assistant',
        subtitle: options?.subtitle || 'Confirm fingerprint or face',
        description: options?.description || 'Your private local data and conversations are secured',
        allowDeviceCredentialFallback: options?.allowDeviceCredentialFallback ?? false,
      });

      const resStr = await ExpoAgentTools.authenticate(params);
      return JSON.parse(resStr) as BiometricAuthResult;
    } catch (e) {
      return {
        success: false,
        error: 'exception',
        message: e instanceof Error ? e.message : 'Authentication encountered an error',
      };
    }
  }

  setAppSwitcherProtection(enabled: boolean): void {
    try {
      ExpoAgentTools?.setAppSwitcherProtection?.(enabled);
    } catch (e) {
      console.warn('[BiometricSecurity] Could not set app switcher protection:', e);
    }
  }

  setAppLocked(isLocked: boolean): void {
    try {
      ExpoAgentTools?.setAppLocked?.(isLocked);
    } catch (e) {
      console.warn('[BiometricSecurity] Could not sync app lock state:', e);
    }
  }

  isKeyInvalidated(): boolean {
    try {
      return ExpoAgentTools?.isKeyInvalidated?.() ?? false;
    } catch {
      return false;
    }
  }

  resetKeystoreKey(): void {
    try {
      ExpoAgentTools?.resetKeystoreKey?.();
    } catch (e) {
      console.warn('[BiometricSecurity] Could not reset Keystore key:', e);
    }
  }

  encryptData(plaintext: string): KeystoreEncryptionResult {
    if (!ExpoAgentTools?.encryptWithKeystore) {
      return { error: 'native_unavailable' };
    }
    try {
      const res = ExpoAgentTools.encryptWithKeystore(plaintext);
      return JSON.parse(res) as KeystoreEncryptionResult;
    } catch (e) {
      return { error: 'encryption_failed', message: String(e) };
    }
  }

  decryptData(ivBase64: string, ciphertextBase64: string): KeystoreDecryptionResult {
    if (!ExpoAgentTools?.decryptWithKeystore) {
      return { success: false, error: 'native_unavailable' };
    }
    try {
      const res = ExpoAgentTools.decryptWithKeystore(ivBase64, ciphertextBase64);
      return JSON.parse(res) as KeystoreDecryptionResult;
    } catch (e) {
      return { success: false, error: 'decryption_failed', message: String(e) };
    }
  }
}
