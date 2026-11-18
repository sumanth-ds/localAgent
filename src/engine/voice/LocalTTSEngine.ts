import { NativeSpeechEngine } from './NativeSpeechEngine';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';

/**
 * LocalTTSEngine manages speech synthesis playback.
 * Connects directly to Android native TextToSpeech engine with zero cloud relay.
 */
export class LocalTTSEngine {
  private static instance?: LocalTTSEngine;

  public static getInstance(): LocalTTSEngine {
    if (!LocalTTSEngine.instance) {
      LocalTTSEngine.instance = new LocalTTSEngine();
    }
    return LocalTTSEngine.instance;
  }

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
    // Avoid an unnecessary native stop round-trip on the response critical
    // path when nothing is playing.
    if (this.streamActive || this.streamQueue.length > 0 || this.speechEngine.isCurrentlySpeaking()) {
      await this.stop();
    } else {
      this.speechEngine.cancelQueuedSpeech();
    }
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
    // FIX ISSUE-007: Reset streamActive before clearing the queue.
    // If a cancel arrives while the pump is mid-flight (streamActive=true),
    // the pump's TTS-progress callback would re-enter pumpStreamingSpeech()
    // and find a stale streamActive=true, permanently blocking future turns.
    this.streamActive = false;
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
      void this.speechEngine
        .speak(next, this.speechRate, 1.0, 1)
        .then((started) => {
          if (!started) {
            unsubscribe();
            this.streamActive = false;
            this.pumpStreamingSpeech();
          }
        })
        .catch((err) => {
          // A rejected native speak() must never wedge the queue in streamActive.
          console.warn('[LocalTTSEngine] Streaming speak failed:', err);
          unsubscribe();
          this.streamActive = false;
          this.pumpStreamingSpeech();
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
    // Clear any stale streaming state to ensure single-shot completion listeners fire
    this.streamActive = false;
    this.streamQueue = [];
    this.streamFinished = true;
    this.streamOnDone = undefined;
    this.speechEngine.cancelQueuedSpeech();

    useVoiceSessionStore.getState().setCurrentSpokenSentence(text);
    let unsubscribe: (() => void) | undefined;
    let finished = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = () => {
      if (finished) return;
      finished = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      useVoiceSessionStore.getState().setCurrentSpokenSentence('');
      unsubscribe?.();
      onDone?.();
    };

    if (onDone) {
      unsubscribe = this.speechEngine.onTtsComplete(finish);
      // Safety watchdog: generous duration (min 60s) so natural speaking pacing and long responses are never cut off prematurely
      const wordCount = text.split(/\s+/).filter(Boolean).length;
      const estimatedMs = Math.max(60000, (wordCount / 1.2) * 1000 + 15000);
      fallbackTimer = setTimeout(finish, estimatedMs);
    }

    const started = await this.speechEngine.speak(text, this.speechRate, 1.0);
    if (!started) finish();
  }

  async stop(): Promise<void> {
    this.cancelStreamingSpeech();
    useVoiceSessionStore.getState().setCurrentSpokenSentence('');
    await this.speechEngine.stopSpeaking();
  }

  /**
   * Google Voice-style smooth audio fade-out for interruptions.
   * Gradually reduces volume over the specified duration before stopping.
   */
  async fadeOut(durationMs: number = 150): Promise<void> {
    // Note: Native volume control requires Android AudioTrack integration
    // For now, implement rapid stop with minimal delay
    // TODO: Implement native audio fade in ExpoVoiceService native module
    if (durationMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(durationMs, 200)));
    }
    await this.stop();
  }

  isActive(): boolean {
    return this.speechEngine.isCurrentlySpeaking();
  }

  /**
   * Concise voice feedback generator for device and UI automation actions.
   * Ensures short, natural auditory cues without verbose boilerplate.
   */
  public static formatFeedback(
    type: 'launching' | 'completed' | 'missing_app' | 'missing_target' | 'security_limit' | 'generic',
    target?: string
  ): string {
    switch (type) {
      case 'launching':
        return `Opening ${target || 'app'}.`;
      case 'completed':
        return 'Done.';
      case 'missing_app':
        return `${target || 'App'} isn't installed.`;
      case 'missing_target':
        return `Couldn't find ${target || 'target'}.`;
      case 'security_limit':
        return 'Android prevents me from closing that app.';
      case 'generic':
      default:
        return target || 'Done.';
    }
  }
}
