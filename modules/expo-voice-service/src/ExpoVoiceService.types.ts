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

export interface WakeWordDetectionEvent {
  phrase: string;
  latencyMs?: number;
  noiseProfile?: 'QUIET' | 'NORMAL' | 'NOISY' | 'VERY_NOISY' | string;
  energyLevel?: 'NORMAL' | 'LOW_ENERGY' | 'VERY_LOW_ENERGY' | string;
  confidence?: number;
}

export interface WakeWordHealthEvent {
  health: 'MIC_OK' | 'AUDIO_PIPELINE_OK' | 'VAD_OK' | 'KWS_OK' | 'VERIFIER_OK' | 'UNHEALTHY' | string;
}

export interface WakeModelMetadataContract {
  modelName: string;
  modelVersion: string;
  wakePhrase: string;
  sampleRate: number;
  modelType: string;
  inputFormat: string;
  thresholdProfile: string;
  trainingProfile: string;
  backend: string;
}

export interface VulkanComputeContextInfo {
  isSupported: boolean;
  vulkanMajor: number;
  vulkanMinor: number;
  vulkanComputeSupported: boolean;
  libVulkanPath: string;
  status: string;
}

export interface ExpoVoiceServiceModuleContract {
  startWakeWordDetection(): Promise<boolean>;
  isWakeWordDetectionRunning?(): Promise<boolean>;
  stopWakeWordDetection(): Promise<void>;
  pauseWakeWordDetection?(): Promise<boolean>;
  getWakeWordHealth?(): Promise<string>;
  getWakeModelMetadata?(): Promise<WakeModelMetadataContract>;
  startVoiceCapture?(): Promise<boolean>;
  stopVoiceCapture?(): Promise<void>;
  setMicSoundPolicy?(suppressStart: boolean, suppressStop: boolean): Promise<boolean>;
  startPcmCapture?(listeningSessionId?: string): Promise<boolean>;
  stopPcmCapture?(): Promise<string>;
  startSpeechRecognition(language?: string, listeningSessionId?: string): Promise<boolean>;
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
  speak(text: string, rate: number, pitch: number, queueMode?: number): Promise<boolean>;
  stopSpeaking(): Promise<boolean>;
  isSpeaking(): boolean;
  isTTSAvailable(): boolean;
  setMuted(muted: boolean): void;
  getAudioMetrics(): AudioMetrics;
  getDeviceHardwareInfo?(): Promise<NativeDeviceHardwareInfo>;
  getRuntimeConditions?(): Promise<NativeRuntimeConditions>;
  sendOverlayResponse?(response: string): Promise<boolean>;
  initVulkanComputeContext?(): Promise<VulkanComputeContextInfo>;
  /** Streams the file through the native SHA-256 implementation. */
  hashFileSha256?(uri: string): Promise<string>;
  addListener(eventName: string, listener: (event: any) => void): { remove: () => void };
}
