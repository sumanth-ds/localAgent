export interface AudioMetrics {
  rms: number;
  peak: number;
  isMuted: boolean;
}

export interface ExpoVoiceServiceModuleContract {
  startWakeWordDetection(): Promise<boolean>;
  stopWakeWordDetection(): Promise<void>;
  startVoiceCapture?(): Promise<boolean>;
  stopVoiceCapture?(): Promise<void>;
  setMuted(muted: boolean): void;
  getAudioMetrics(): AudioMetrics;
}
