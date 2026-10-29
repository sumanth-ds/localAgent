import { NativeSpeechEngine } from './NativeSpeechEngine';

/**
 * LocalTTSEngine manages speech synthesis playback.
 * Connects directly to Android native TextToSpeech engine with zero cloud relay.
 */
export class LocalTTSEngine {
  private speechEngine = NativeSpeechEngine.getInstance();
  private speechRate = 1.0;

  setSpeechRate(rate: number): void {
    this.speechRate = Math.max(0.5, Math.min(2.0, rate));
  }

  async speak(text: string, onDone?: () => void): Promise<void> {
    await this.speechEngine.speak(text, this.speechRate, 1.0);
    if (onDone) {
      setTimeout(onDone, 1200);
    }
  }

  async stop(): Promise<void> {
    await this.speechEngine.stopSpeaking();
  }

  isActive(): boolean {
    return this.speechEngine.isCurrentlySpeaking();
  }
}
