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
  addListener(eventName: string, listener: (event: any) => void): { remove: () => void };
}
