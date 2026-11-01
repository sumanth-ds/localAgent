export interface AudioMetrics {
  rms: number;
  peak: number;
  isMuted: boolean;
}

export interface SpeechRecognitionLanguage {
  tag: string;
  name: string;
  status: 'installed' | 'pending' | 'downloadable';
}

export interface SpeechRecognitionLanguageSupport {
  available: boolean;
  defaultLanguage: string;
  languages: SpeechRecognitionLanguage[];
  message?: string;
}

export interface NativeDeviceHardwareInfo {
  totalRamMb: number;
  availableRamMb: number;
  isLowMemory: boolean;
  totalStorageMb: number;
  availableStorageMb: number;
  cpuCores: number;
  cpuArchitecture: string;
  cpuFeatures: string[];
  supportedAbis: string[];
  socModel: string;
  socManufacturer: string;
  deviceBrand: string;
  deviceModel: string;
  deviceName: string;
  physicalGpuName?: string;
  osVersion: string;
  apiLevel: number;
  securityPatch: string;
  thermalStatus?: 'UNKNOWN' | 'NORMAL' | 'LIGHT' | 'MODERATE' | 'SEVERE' | 'CRITICAL' | 'EMERGENCY' | 'SHUTDOWN';
  batteryPercent?: number | null;
  isCharging?: boolean | null;
  isPowerSaveMode?: boolean | null;
}

export interface NativeRuntimeConditions {
  thermalStatus: 'UNKNOWN' | 'NORMAL' | 'LIGHT' | 'MODERATE' | 'SEVERE' | 'CRITICAL' | 'EMERGENCY' | 'SHUTDOWN';
  batteryPercent: number | null;
  isCharging: boolean | null;
  isPowerSaveMode: boolean | null;
}

export interface ModelHashProgress {
  path: string;
  bytesHashed: number;
  totalBytes: number;
}

export interface ExpoVoiceServiceModuleContract {
  startWakeWordDetection(): Promise<boolean>;
  isWakeWordDetectionRunning?(): Promise<boolean>;
  stopWakeWordDetection(): Promise<void>;
  pauseWakeWordDetection?(): Promise<boolean>;
  startVoiceCapture?(): Promise<boolean>;
  stopVoiceCapture?(): Promise<void>;
  startSpeechRecognition(language?: string): Promise<boolean>;
  getSpeechRecognitionLanguages(): Promise<SpeechRecognitionLanguageSupport>;
  downloadSpeechRecognitionLanguage(language: string): Promise<boolean>;
  setSpeechRecognitionLanguage(language: string): Promise<boolean>;
  openSpeechRecognitionSettings(): Promise<boolean>;
  stopSpeechRecognition(): Promise<boolean>;
  cancelSpeechRecognition?(): Promise<boolean>;
  isSTTAvailable(): boolean;
  isDefaultVoiceAssistant(): boolean;
  openVoiceAssistantSettings(): Promise<boolean>;
  consumeAssistantInvocation(): { invoked: boolean; transcript: string };
  speak(text: string, rate: number, pitch: number): Promise<boolean>;
  stopSpeaking(): Promise<boolean>;
  isSpeaking(): boolean;
  isTTSAvailable(): boolean;
  setMuted(muted: boolean): void;
  getAudioMetrics(): AudioMetrics;
  getDeviceHardwareInfo?(): Promise<NativeDeviceHardwareInfo>;
  getRuntimeConditions?(): Promise<NativeRuntimeConditions>;
  sendOverlayResponse?(response: string): Promise<boolean>;
  /** Streams the file through the native SHA-256 implementation. */
  hashFileSha256?(uri: string): Promise<string>;
  addListener(eventName: string, listener: (event: any) => void): { remove: () => void };
}
