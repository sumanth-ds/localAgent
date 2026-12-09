/**
 * @file AudioPlaybackController.ts
 * @description Modular controller for audio playback lifecycle, decoupling audio output
 * from the conversation state machine.
 *
 * Guarantees:
 * 1. Playback completion events always fire (eliminates the stuck "speaking" state).
 * 2. Rapid and clean stopping/fadeout during barge-in.
 * 3. Rejection of stale playback events from superseded or cancelled responses.
 * 4. Safety watchdog timeout to recover if the native TTS driver drops completion events.
 */

import { Logger } from '../../diagnostics/Logger';

export interface PlaybackOptions {
  responseId?: string;
  speechRate?: number;
  pitch?: number;
  /** Maximum time in ms before fallback completion watchdog fires (auto-calculated if omitted) */
  watchdogTimeoutMs?: number;
}

export interface PlaybackCompletionEvent {
  responseId: string;
  completedNaturally: boolean;
  interrupted: boolean;
  durationMs: number;
}

export type PlaybackStartListener = (responseId: string, text: string) => void;
export type PlaybackCompletionListener = (event: PlaybackCompletionEvent) => void;
export type PlaybackErrorListener = (responseId: string, error: string) => void;

export interface TTSEngineAdapter {
  speak: (text: string, onDone?: (outcome?: string, playbackId?: string) => void) => Promise<boolean | string | void>;
  stop: () => Promise<boolean | void>;
  fadeOut?: (durationMs?: number) => Promise<void>;
  cancelStreamingSpeech?: () => void;
  beginStreamingSpeech?: (onDone?: (outcome?: string, playbackId?: string) => void) => Promise<string | void> | void;
  enqueueStreamingSpeech?: (chunk: string) => void;
  finishStreamingSpeech?: () => void;
  isCurrentlySpeaking?: () => boolean;
}

export class AudioPlaybackController {
  private static instance: AudioPlaybackController | null = null;
  private ttsEngine: TTSEngineAdapter;
  private isPlaying = false;
  private currentResponseId: string | null = null;
  private playbackStartedAt = 0;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;

  private startListeners = new Set<PlaybackStartListener>();
  private completionListeners = new Set<PlaybackCompletionListener>();
  private errorListeners = new Set<PlaybackErrorListener>();

  static getInstance(customEngine?: TTSEngineAdapter): AudioPlaybackController {
    if (!this.instance) {
      this.instance = new AudioPlaybackController(customEngine);
    } else if (customEngine) {
      this.instance.setEngine(customEngine);
    }
    return this.instance;
  }

  constructor(customEngine?: TTSEngineAdapter) {
    this.ttsEngine = customEngine ?? this.resolveDefaultTtsEngine();
  }

  setEngine(engine: TTSEngineAdapter): void {
    this.ttsEngine = engine;
  }

  private resolveDefaultTtsEngine(): TTSEngineAdapter {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { LocalTTSEngine } = require('../LocalTTSEngine');
      return LocalTTSEngine.getInstance();
    } catch (e) {
      Logger.debug('AudioPlaybackController', 'Default TTS engine fallback used', {
        error: e instanceof Error ? e.message : String(e),
      });
      return {
        speak: async (_t: string, cb?: () => void) => {
          setTimeout(() => cb?.(), 50);
        },
        stop: async () => {},
        fadeOut: async () => {},
        cancelStreamingSpeech: () => {},
        isCurrentlySpeaking: () => false,
      };
    }
  }

  /**
   * Starts playback of a speech utterance.
   * Returns a promise that resolves when playback is initiated or completed.
   */
  async play(text: string, options: PlaybackOptions = {}): Promise<boolean> {
    const responseId = options.responseId || `audio-${Date.now()}`;
    const cleanText = text.trim();

    // If an existing playback is running, stop it first
    if (this.isPlaying) {
      await this.stop('Superseded by new playback');
    }

    if (!cleanText) {
      this.notifyCompletion({
        responseId,
        completedNaturally: true,
        interrupted: false,
        durationMs: 0,
      });
      return false;
    }

    this.isPlaying = true;
    this.currentResponseId = responseId;
    this.playbackStartedAt = Date.now();

    this.notifyStart(responseId, cleanText);

    // Calculate dynamic watchdog timeout:
    // Average speech rate is ~150 words per minute (2.5 words/sec, or ~400ms per word).
    // Allow ample margin + base 2500ms buffer so normal speech is never cut off,
    // but a dropped native event will safely recover within bounded time.
    const wordCount = cleanText.split(/\s+/).length;
    const estimatedDurationMs = Math.max(60000, (wordCount / 1.5) * 1000 * 2.0 + 15000);
    const watchdogDuration = options.watchdogTimeoutMs || estimatedDurationMs;

    this.clearWatchdog();
    this.watchdogTimer = setTimeout(() => {
      if (this.isPlaying && this.currentResponseId === responseId) {
        Logger.warn('AudioPlaybackController', 'Safety watchdog triggered recovering state', {
          responseId,
          watchdogDurationMs: watchdogDuration,
        });
        this.finalizePlayback(responseId, true, false);
      }
    }, watchdogDuration);

    try {
      let completed = false;
      const onDone = () => {
        if (completed) return;
        completed = true;
        this.clearWatchdog();
        // Guard against stale callbacks from previously superseded playback
        if (this.currentResponseId === responseId) {
          this.finalizePlayback(responseId, true, false);
        }
      };

      await this.ttsEngine.speak(cleanText, onDone);
      return true;
    } catch (err: unknown) {
      this.clearWatchdog();
      if (this.currentResponseId === responseId) {
        this.isPlaying = false;
        this.notifyError(responseId, err instanceof Error ? err.message : String(err || 'Playback failed'));
        this.finalizePlayback(responseId, false, false);
      }
      return false;
    }
  }

  /**
   * Immediately stops audio playback (e.g. for user barge-in).
   * Discards queued chunks and ensures completion listeners are notified with interrupted=true.
   */
  async stop(_reason = 'User interruption'): Promise<void> {
    this.clearWatchdog();
    if (!this.isPlaying && !this.currentResponseId) {
      return;
    }

    const responseId = this.currentResponseId || 'unknown';
    this.isPlaying = false;
    this.currentResponseId = null;

    try {
      this.ttsEngine.cancelStreamingSpeech?.();
      await this.ttsEngine.stop();
    } catch (err) {
      Logger.warn('AudioPlaybackController', 'Error stopping TTS engine', {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      this.notifyCompletion({
        responseId,
        completedNaturally: false,
        interrupted: true,
        durationMs: Date.now() - this.playbackStartedAt,
      });
    }
  }

  /**
   * Smoothly fades out audio over a short duration before stopping.
   * Ideal for non-jarring barge-in experience.
   */
  async fadeOut(durationMs = 150): Promise<void> {
    this.clearWatchdog();
    if (!this.isPlaying && !this.currentResponseId) {
      return;
    }

    const responseId = this.currentResponseId || 'unknown';
    this.isPlaying = false;
    this.currentResponseId = null;

    try {
      this.ttsEngine.cancelStreamingSpeech?.();
      if (typeof this.ttsEngine.fadeOut === 'function') {
        await this.ttsEngine.fadeOut(durationMs);
      } else {
        await this.ttsEngine.stop();
      }
    } catch (err) {
      Logger.warn('AudioPlaybackController', 'Error during fadeOut', {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      this.notifyCompletion({
        responseId,
        completedNaturally: false,
        interrupted: true,
        durationMs: Date.now() - this.playbackStartedAt,
      });
    }
  }

  /**
   * Checks if audio is currently playing.
   */
  getIsPlaying(): boolean {
    if (this.isPlaying) return true;
    return typeof this.ttsEngine.isCurrentlySpeaking === 'function'
      ? this.ttsEngine.isCurrentlySpeaking()
      : false;
  }

  getCurrentResponseId(): string | null {
    return this.currentResponseId;
  }

  onPlaybackStart(listener: PlaybackStartListener): () => void {
    this.startListeners.add(listener);
    return () => this.startListeners.delete(listener);
  }

  onPlaybackComplete(listener: PlaybackCompletionListener): () => void {
    this.completionListeners.add(listener);
    return () => this.completionListeners.delete(listener);
  }

  onPlaybackError(listener: PlaybackErrorListener): () => void {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  private finalizePlayback(responseId: string, completedNaturally: boolean, interrupted: boolean): void {
    this.clearWatchdog();
    this.isPlaying = false;
    this.currentResponseId = null;

    this.notifyCompletion({
      responseId,
      completedNaturally,
      interrupted,
      durationMs: Date.now() - this.playbackStartedAt,
    });
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  private notifyStart(responseId: string, text: string): void {
    this.startListeners.forEach((listener) => {
      try {
        listener(responseId, text);
      } catch (err) {
        Logger.warn('AudioPlaybackController', 'Start listener error', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }

  private notifyCompletion(event: PlaybackCompletionEvent): void {
    this.completionListeners.forEach((listener) => {
      try {
        listener(event);
      } catch (err) {
        Logger.warn('AudioPlaybackController', 'Completion listener error', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }

  private notifyError(responseId: string, error: string): void {
    this.errorListeners.forEach((listener) => {
      try {
        listener(responseId, error);
      } catch (err) {
        Logger.warn('AudioPlaybackController', 'Error listener error', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }
}
