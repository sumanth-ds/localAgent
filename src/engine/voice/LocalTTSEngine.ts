import { NativeSpeechEngine } from './NativeSpeechEngine';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import type { PlaybackTerminalOutcome } from './modular/AudioSessionCoordinator';

/**
 * LocalTTSEngine is the single playback owner for speech synthesis.
 * Enforces one active playbackId at a time, supersedes concurrent requests,
 * and rejects stale completion/progress callbacks from older playbackIds.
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
  private playbackCounter = 0;
  private activePlaybackId: string | null = null;
  private streamQueue: string[] = [];
  private streamActive = false;
  private streamFinished = false;
  private streamOnDone?: (outcome: PlaybackTerminalOutcome, playbackId: string) => void;

  getActivePlaybackId(): string | null {
    return this.activePlaybackId;
  }

  private nextPlaybackId(): string {
    return `pb-${++this.playbackCounter}-${Date.now()}`;
  }

  setSpeechRate(rate: number): void {
    this.speechRate = Math.max(0.5, Math.min(2.0, rate));
  }

  async beginStreamingSpeech(
    onDone?: (outcome: PlaybackTerminalOutcome, playbackId: string) => void
  ): Promise<string> {
    // Supersede any existing playback atomically before starting the new stream
    const prevOnDone = this.streamOnDone;
    const prevId = this.activePlaybackId;
    this.streamOnDone = undefined;
    if (prevId && prevOnDone) {
      prevOnDone('SUPERSEDED', prevId);
    }

    if (this.streamActive || this.streamQueue.length > 0 || this.speechEngine.isCurrentlySpeaking()) {
      await this.stopInternal('SUPERSEDED');
    } else {
      this.speechEngine.cancelQueuedSpeech();
    }

    const playbackId = this.nextPlaybackId();
    this.activePlaybackId = playbackId;
    this.streamQueue = [];
    this.streamActive = false;
    this.streamFinished = false;
    this.streamOnDone = onDone;
    this.speechEngine.beginQueuedSpeech();
    return playbackId;
  }

  enqueueStreamingSpeech(text: string): void {
    const sentence = text.trim();
    if (!sentence || this.streamFinished || !this.activePlaybackId) return;
    this.streamQueue.push(sentence);
    this.pumpStreamingSpeech(this.activePlaybackId);
  }

  finishStreamingSpeech(): void {
    this.streamFinished = true;
    if (this.activePlaybackId) {
      this.pumpStreamingSpeech(this.activePlaybackId);
    }
  }

  cancelStreamingSpeech(): void {
    const prevId = this.activePlaybackId;
    const prevOnDone = this.streamOnDone;
    this.activePlaybackId = null;
    this.streamActive = false;
    this.streamQueue = [];
    this.streamFinished = true;
    this.streamOnDone = undefined;
    useVoiceSessionStore.getState().setCurrentSpokenSentence('');
    this.speechEngine.cancelQueuedSpeech();
    if (prevId && prevOnDone) {
      prevOnDone('CANCELLED', prevId);
    }
  }

  private pumpStreamingSpeech(expectedPlaybackId: string): void {
    if (expectedPlaybackId !== this.activePlaybackId) return;
    if (this.streamActive) return;

    const next = this.streamQueue.shift();
    if (next) {
      this.streamActive = true;
      useVoiceSessionStore.getState().setCurrentSpokenSentence(next);
      const unsubscribe = this.speechEngine.onTtsProgress(() => {
        unsubscribe();
        if (expectedPlaybackId !== this.activePlaybackId) return;
        this.streamActive = false;
        this.pumpStreamingSpeech(expectedPlaybackId);
      });
      void this.speechEngine
        .speak(next, this.speechRate, 1.0, 1)
        .then((started) => {
          if (expectedPlaybackId !== this.activePlaybackId) {
            unsubscribe();
            return;
          }
          if (!started) {
            unsubscribe();
            this.streamActive = false;
            this.pumpStreamingSpeech(expectedPlaybackId);
          }
        })
        .catch((err) => {
          console.warn('[LocalTTSEngine] Streaming speak failed:', err);
          unsubscribe();
          if (expectedPlaybackId !== this.activePlaybackId) return;
          this.streamActive = false;
          this.pumpStreamingSpeech(expectedPlaybackId);
        });
      return;
    }

    if (this.streamFinished) {
      const onDone = this.streamOnDone;
      this.streamOnDone = undefined;
      if (this.activePlaybackId === expectedPlaybackId) {
        this.activePlaybackId = null;
      }
      useVoiceSessionStore.getState().setCurrentSpokenSentence('');
      this.speechEngine.finishQueuedSpeech();
      onDone?.('COMPLETED', expectedPlaybackId);
    }
  }

  async speak(
    text: string,
    onDone?: (outcome: PlaybackTerminalOutcome, playbackId: string) => void
  ): Promise<string> {
    const prevId = this.activePlaybackId;
    const prevOnDone = this.streamOnDone;
    this.streamOnDone = undefined;
    if (prevId && prevOnDone) {
      prevOnDone('SUPERSEDED', prevId);
    }

    if (this.streamActive || this.streamQueue.length > 0 || this.speechEngine.isCurrentlySpeaking()) {
      await this.stopInternal('SUPERSEDED');
    }

    const playbackId = this.nextPlaybackId();
    this.activePlaybackId = playbackId;
    this.streamActive = false;
    this.streamQueue = [];
    this.streamFinished = true;
    this.speechEngine.cancelQueuedSpeech();

    useVoiceSessionStore.getState().setCurrentSpokenSentence(text);
    let unsubscribe: (() => void) | undefined;
    let finished = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (outcome: PlaybackTerminalOutcome) => {
      if (finished) return;
      finished = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      unsubscribe?.();
      if (this.activePlaybackId === playbackId) {
        this.activePlaybackId = null;
        useVoiceSessionStore.getState().setCurrentSpokenSentence('');
        onDone?.(outcome, playbackId);
      }
    };

    if (onDone) {
      unsubscribe = this.speechEngine.onTtsComplete(() => finish('COMPLETED'));
      const wordCount = text.split(/\s+/).filter(Boolean).length;
      const estimatedMs = Math.max(60000, (wordCount / 1.2) * 1000 + 15000);
      fallbackTimer = setTimeout(() => finish('FAILED'), estimatedMs);
    }

    const started = await this.speechEngine.speak(text, this.speechRate, 1.0);
    if (!started) {
      finish('FAILED');
    }
    return playbackId;
  }

  private async stopInternal(outcome: 'CANCELLED' | 'SUPERSEDED'): Promise<void> {
    const prevId = this.activePlaybackId;
    const prevOnDone = this.streamOnDone;
    this.activePlaybackId = null;
    this.streamActive = false;
    this.streamQueue = [];
    this.streamFinished = true;
    this.streamOnDone = undefined;
    useVoiceSessionStore.getState().setCurrentSpokenSentence('');
    this.speechEngine.cancelQueuedSpeech();
    await this.speechEngine.stopSpeaking();
    if (prevId && prevOnDone) {
      prevOnDone(outcome, prevId);
    }
  }

  async stop(): Promise<void> {
    await this.stopInternal('CANCELLED');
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
