export interface BiometricAvailabilityResult {
  status: 'success' | 'no_hardware' | 'hw_unavailable' | 'none_enrolled' | 'security_update_required' | 'unknown';
  deviceCredentialAllowed: boolean;
  supportedTypes: ('fingerprint' | 'face' | 'iris')[];
  isHardwareAvailable: boolean;
  hasEnrolledBiometrics: boolean;
  isHardwareBacked: boolean;
}

export interface BiometricAuthResult {
  success: boolean;
  authType?: 'biometric' | 'device_credential' | 'unknown';
  timestamp?: number;
  error?: 'canceled' | 'lockout' | 'lockout_permanent' | 'none_enrolled' | 'hardware_unavailable' | 'biometric_enrollment_changed' | 'exception' | 'error';
  code?: number;
  message?: string;
}

export interface KeystoreEncryptionResult {
  iv?: string;
  ciphertext?: string;
  error?: string;
  message?: string;
}

export interface KeystoreDecryptionResult {
  success: boolean;
  plaintext?: string;
  error?: string;
  message?: string;
}

export interface NetworkTrafficStatsResult {
  supported: boolean;
  rxBytes: number | null;
  txBytes: number | null;
  totalBytes: number | null;
  scope: 'app_uid_since_boot' | 'unavailable';
}

export interface TextRecognitionResult {
  success: boolean;
  text?: string;
  pagesProcessed?: number;
  pageLimitReached?: boolean;
  error?: string;
  message?: string;
}

export interface ExpoAgentToolsModuleContract {
  executeTool(toolName: string, paramsJson: string): Promise<string>;
  getAvailableTools(): string[];
  recognizeText(uri: string): Promise<string>;
  recognizePdfText(uri: string): Promise<string>;
  getNetworkTrafficStats(): string;

  canAuthenticate(): Promise<string>;
  authenticate(paramsJson: string): Promise<string>;
  setAppSwitcherProtection(enabled: boolean): void;
  setAppLocked(isLocked: boolean): void;
  isAppLocked(): boolean;
  isKeyInvalidated(): boolean;
  resetKeystoreKey(): void;
  encryptWithKeystore(plaintext: string): string;
  decryptWithKeystore(ivBase64: string, ciphertextBase64: string): string;
  restartApp(): boolean;
  executeDeviceAction(action: string, target?: string | null, paramsJson?: string): Promise<string>;
  isAccessibilityAvailable(): boolean;
  inspectUI(): string;
  executeUIAction(nodeId: string, action: string, paramsJson?: string): Promise<string>;
  verifyUIStateChanged(expectedPackage?: string | null, timeoutMs?: number): Promise<boolean>;
  resolveApp(query: string): string;
  getDeviceAutomationStatus(): string;
  openAccessibilitySettings(): boolean;
  isNetworkAvailable?: () => boolean;
  openNetworkSettingsPanel?: () => boolean;
  getSecurityReport(): string;
  addListener?: (eventName: string, listener: (event: Record<string, unknown>) => void) => { remove: () => void };
}
