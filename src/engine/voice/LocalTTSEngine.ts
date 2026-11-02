import { NativeSpeechEngine } from './NativeSpeechEngine';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';

/**
 * LocalTTSEngine manages speech synthesis playback.
 * Connects directly to Android native TextToSpeech engine with zero cloud relay.
 */
export class LocalTTSEngine {
  private speechEngine = NativeSpeechEngine.getInstance();
  private speechRate = 1.0;
  private streamQueue: string[] = [];
  private streamActive = false;
  private streamFinished = false;
  private streamOnDone?: () => void;

  setSpeechRate(rate: number): void {
    this.speechRate = Math.max(0.5, Math.min(2.0, rate));
  }

  async beginStreamingSpeech(onDone?: () => void): Promise<void> {
    await this.stop();
    this.streamQueue = [];
    this.streamActive = false;
    this.streamFinished = false;
    this.streamOnDone = onDone;
    this.speechEngine.beginQueuedSpeech();
  }

  enqueueStreamingSpeech(text: string): void {
    const sentence = text.trim();
    if (!sentence || this.streamFinished) return;
    this.streamQueue.push(sentence);
    this.pumpStreamingSpeech();
  }

  finishStreamingSpeech(): void {
    this.streamFinished = true;
    this.pumpStreamingSpeech();
  }

  cancelStreamingSpeech(): void {
    this.streamQueue = [];
    this.streamFinished = true;
    this.streamOnDone = undefined;
    useVoiceSessionStore.getState().setCurrentSpokenSentence('');
    this.speechEngine.cancelQueuedSpeech();
  }

  private pumpStreamingSpeech(): void {
    if (this.streamActive) return;
    const next = this.streamQueue.shift();
    if (next) {
      this.streamActive = true;
      useVoiceSessionStore.getState().setCurrentSpokenSentence(next);
      const unsubscribe = this.speechEngine.onTtsProgress(() => {
        unsubscribe();
        this.streamActive = false;
        this.pumpStreamingSpeech();
      });
      void this.speechEngine.speak(next, this.speechRate, 1.0).then((started) => {
        if (!started) {
          unsubscribe();
          this.streamActive = false;
          this.pumpStreamingSpeech();
        }
      });
      return;
    }
    if (this.streamFinished) {
      const onDone = this.streamOnDone;
      this.streamOnDone = undefined;
      useVoiceSessionStore.getState().setCurrentSpokenSentence('');
      this.speechEngine.finishQueuedSpeech();
      onDone?.();
    }
  }

  async speak(text: string, onDone?: () => void): Promise<void> {
    useVoiceSessionStore.getState().setCurrentSpokenSentence(text);
    let unsubscribe: (() => void) | undefined;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      useVoiceSessionStore.getState().setCurrentSpokenSentence('');
      unsubscribe?.();
      onDone?.();
    };
    if (onDone) unsubscribe = this.speechEngine.onTtsComplete(finish);
    const started = await this.speechEngine.speak(text, this.speechRate, 1.0);
    if (!started) finish();
  }

  async stop(): Promise<void> {
    useVoiceSessionStore.getState().setCurrentSpokenSentence('');
    await this.speechEngine.stopSpeaking();
  }

  isActive(): boolean {
    return this.speechEngine.isCurrentlySpeaking();
  }
}
