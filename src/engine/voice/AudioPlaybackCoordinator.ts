import { LocalTTSEngine } from './LocalTTSEngine';
import { Logger } from '../diagnostics/Logger';

export type AudioPlaybackOwner = 'chat' | 'voice' | null;

export interface AudioPlaybackSnapshot {
  owner: AudioPlaybackOwner;
  activeMessageId: string | null;
  isSpeaking: boolean;
  error: string | null;
}

type PlaybackListener = (snapshot: AudioPlaybackSnapshot) => void;

/**
 * Centralized coordinator for on-device TTS playback across Chat and Voice screens.
 * Guarantees a single active playback owner at any moment.
 */
export class AudioPlaybackCoordinator {
  private static instance?: AudioPlaybackCoordinator;

  static getInstance(): AudioPlaybackCoordinator {
    if (!AudioPlaybackCoordinator.instance) {
      AudioPlaybackCoordinator.instance = new AudioPlaybackCoordinator();
    }
    return AudioPlaybackCoordinator.instance;
  }

  private tts = LocalTTSEngine.getInstance();
  private snapshot: AudioPlaybackSnapshot = {
    owner: null,
    activeMessageId: null,
    isSpeaking: false,
    error: null,
  };
  private listeners = new Set<PlaybackListener>();
  private requestCounter = 0;

  getSnapshot(): AudioPlaybackSnapshot {
    return this.snapshot;
  }

  subscribe(listener: PlaybackListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(next: Partial<AudioPlaybackSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...next };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  async speakMessage(messageId: string, text: string): Promise<boolean> {
    const cleanText = text.trim();
    if (!cleanText) return false;

    // Toggle off if the same message is already playing
    if (
      this.snapshot.isSpeaking &&
      this.snapshot.owner === 'chat' &&
      this.snapshot.activeMessageId === messageId
    ) {
      await this.stop();
      return false;
    }

    const requestId = ++this.requestCounter;

    try {
      await this.tts.stop();
      if (requestId !== this.requestCounter) return false;

      this.emit({
        owner: 'chat',
        activeMessageId: messageId,
        isSpeaking: true,
        error: null,
      });

      await this.tts.beginStreamingSpeech((outcome) => {
        if (requestId !== this.requestCounter) return;
        if (outcome !== 'SUPERSEDED') {
          this.emit({
            owner: null,
            activeMessageId: null,
            isSpeaking: false,
          });
        }
      });

      if (requestId !== this.requestCounter) return false;

      this.tts.enqueueStreamingSpeech(cleanText);
      this.tts.finishStreamingSpeech();
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'TTS playback failed';
      Logger.warn('AudioPlaybackCoordinator', 'Message speech failed', {
        messageId,
        error: msg,
      });
      if (requestId === this.requestCounter) {
        this.emit({
          owner: null,
          activeMessageId: null,
          isSpeaking: false,
          error: msg,
        });
      }
      return false;
    }
  }

  async stop(): Promise<void> {
    this.requestCounter++;
    try {
      await this.tts.stop();
    } catch (error) {
      Logger.warn('AudioPlaybackCoordinator', 'Stop playback error', {
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.emit({
        owner: null,
        activeMessageId: null,
        isSpeaking: false,
      });
    }
  }
}
