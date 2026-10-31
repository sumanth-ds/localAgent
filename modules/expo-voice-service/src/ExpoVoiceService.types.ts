export interface AudioMetrics {
  rms: number;
  peak: number;
  isMuted: boolean;
}

export interface ExpoVoiceServiceModuleContract {
  startWakeWordDetection(): Promise<boolean>;
  stopWakeWordDetection(): Promise<void>;
  pauseWakeWordDetection?(): Promise<boolean>;
  startVoiceCapture?(): Promise<boolean>;
  stopVoiceCapture?(): Promise<void>;
  startSpeechRecognition(language?: string): Promise<boolean>;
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
  addListener(eventName: string, listener: (...args: any[]) => void): { remove: () => void };
}
