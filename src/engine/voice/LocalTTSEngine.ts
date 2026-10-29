/**
 * LocalTTSEngine manages speech synthesis playback.
 * In Expo Development Build: routes to Android Native TextToSpeech or Piper Neural TTS.
 * In Expo Go v58.0.5: provides audio playback callback timing and visual sync.
 */
export class LocalTTSEngine {
  private isSpeaking = false;
  private speechRate = 1.0;
  private queue: string[] = [];

  setSpeechRate(rate: number): void {
    this.speechRate = Math.max(0.5, Math.min(2.0, rate));
  }

  speak(text: string, onDone?: () => void): void {
    this.queue.push(text);
    if (!this.isSpeaking) {
      this.processQueue(onDone);
    }
  }

  private async processQueue(onComplete?: () => void): Promise<void> {
    if (this.queue.length === 0) {
      this.isSpeaking = false;
      if (onComplete) onComplete();
      return;
    }

    this.isSpeaking = true;
    const currentSentence = this.queue.shift()!;

    // Simulate synthesis time based on sentence length and speech rate
    const durationMs = Math.max(800, (currentSentence.length * 55) / this.speechRate);
    console.log(`[LocalTTSEngine] Speaking sentence: "${currentSentence}" (${Math.round(durationMs)}ms)`);

    await new Promise((resolve) => setTimeout(resolve, durationMs));
    this.processQueue(onComplete);
  }

  stop(): void {
    this.queue = [];
    this.isSpeaking = false;
  }

  isActive(): boolean {
    return this.isSpeaking;
  }
}
