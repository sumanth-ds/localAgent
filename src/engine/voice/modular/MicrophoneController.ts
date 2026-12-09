/**
 * @file MicrophoneController.ts
 * @description Modular controller managing microphone capture lifecycle,
 * forwarding coordinator-owned listening tokens, and providing bounded
 * awaited shutdown for half-duplex coordination.
 */

import { Logger } from '../../diagnostics/Logger';
import type { MicShutdownOutcome } from './AudioSessionCoordinator';

export interface SpeechEngineAdapter {
  startListening: (language?: string, listeningSessionId?: string) => Promise<boolean>;
  stopListening: () => Promise<boolean | MicShutdownOutcome>;
  checkPermission?: () => Promise<boolean>;
  getState?: () => string;
}

export type MicState = 'INACTIVE' | 'STARTING' | 'CAPTURING' | 'ERROR';

export class MicrophoneController {
  private static instance: MicrophoneController | null = null;
  private speechEngine: SpeechEngineAdapter;
  private micState: MicState = 'INACTIVE';
  private continuousMode = true;
  private currentLanguage?: string;
  private isCapturingRequested = false;
  private sessionCounter = 0;
  private activeSessionId: string | null = null;

  static getInstance(speechEngine?: SpeechEngineAdapter): MicrophoneController {
    if (!this.instance) {
      this.instance = new MicrophoneController(speechEngine);
    } else if (speechEngine) {
      this.instance.setEngine(speechEngine);
    }
    return this.instance;
  }

  constructor(speechEngine?: SpeechEngineAdapter) {
    this.speechEngine = speechEngine || this.resolveDefaultEngine();
  }

  setEngine(engine: SpeechEngineAdapter): void {
    this.speechEngine = engine;
  }

  private resolveDefaultEngine(): SpeechEngineAdapter {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { NativeSpeechEngine } = require('../NativeSpeechEngine');
      return NativeSpeechEngine.getInstance();
    } catch (e) {
      Logger.debug('MicrophoneController', 'Default speech engine fallback used', {
        error: e instanceof Error ? e.message : String(e),
      });
      return {
        startListening: async () => true,
        stopListening: async () => true,
        getState: () => 'IDLE',
      };
    }
  }

  setContinuousMode(continuous: boolean): void {
    this.continuousMode = continuous;
  }

  getMicState(): MicState {
    return this.micState;
  }

  getActiveSessionId(): string | null {
    return this.activeSessionId;
  }

  /**
   * Starts or resumes microphone capture for speech recognition.
   * Forwards the coordinator-owned listeningToken to the speech engine.
   */
  async startCapture(language?: string, listeningToken?: string): Promise<boolean> {
    this.isCapturingRequested = true;
    if (language !== undefined) {
      this.currentLanguage = language;
    }
    const sessionId = listeningToken || `mic-${++this.sessionCounter}`;
    this.activeSessionId = sessionId;
    this.micState = 'STARTING';

    try {
      if (typeof this.speechEngine.checkPermission === 'function') {
        const permitted = await this.speechEngine.checkPermission();
        if (!permitted || this.activeSessionId !== sessionId) {
          this.isCapturingRequested = false;
          if (this.activeSessionId === sessionId) {
            this.activeSessionId = null;
            this.micState = 'ERROR';
          }
          return false;
        }
      }
      const started = await this.speechEngine.startListening(this.currentLanguage, sessionId);
      if (this.activeSessionId !== sessionId) {
        if (started) {
          await Promise.resolve(this.speechEngine.stopListening()).catch(() => undefined);
        }
        return false;
      }
      if (started) {
        this.micState = 'CAPTURING';
      } else {
        this.activeSessionId = null;
        this.isCapturingRequested = false;
        this.micState = 'ERROR';
      }
      return started;
    } catch (err) {
      Logger.warn('MicrophoneController', 'Error starting capture', {
        error: err instanceof Error ? err.message : String(err),
      });
      if (this.activeSessionId === sessionId) {
        this.activeSessionId = null;
      }
      this.isCapturingRequested = false;
      this.micState = 'ERROR';
      return false;
    }
  }

  /**
   * Starts capture only when the recognizer is not already live.
   */
  async ensureCapture(language?: string, listeningToken?: string): Promise<boolean> {
    if (language !== undefined) this.currentLanguage = language;

    const engineState =
      typeof this.speechEngine.getState === 'function' ? this.speechEngine.getState() : undefined;
    const isLive = engineState
      ? engineState === 'LISTENING' || engineState === 'STARTING' || engineState === 'RECORDING'
      : this.micState === 'CAPTURING' || this.micState === 'STARTING';

    if (isLive) {
      this.isCapturingRequested = true;
      this.micState = 'CAPTURING';
      return true;
    }

    return this.startCapture(this.currentLanguage, listeningToken);
  }

  /**
   * Awaited, bounded microphone shutdown returning an honest MicShutdownOutcome.
   */
  async stopCaptureAndAwait(timeoutMs = 600): Promise<MicShutdownOutcome> {
    this.activeSessionId = null;
    this.isCapturingRequested = false;
    this.micState = 'INACTIVE';

    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const stopPromise = Promise.resolve(this.speechEngine.stopListening()).then((res): MicShutdownOutcome => {
        if (
          res === 'CANCEL_REQUESTED' ||
          res === 'LIFECYCLE_TERMINATED' ||
          res === 'TIMEOUT' ||
          res === 'FAILED'
        ) {
          return res;
        }
        return res ? 'LIFECYCLE_TERMINATED' : 'FAILED';
      });

      const timeoutPromise = new Promise<MicShutdownOutcome>((resolve) => {
        timer = setTimeout(() => resolve('TIMEOUT'), timeoutMs);
      });

      return await Promise.race([stopPromise, timeoutPromise]);
    } catch (err) {
      Logger.warn('MicrophoneController', 'Error stopping capture', {
        error: err instanceof Error ? err.message : String(err),
      });
      return 'FAILED';
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Stops microphone capture.
   */
  async stopCapture(): Promise<boolean> {
    const outcome = await this.stopCaptureAndAwait();
    return outcome === 'LIFECYCLE_TERMINATED' || outcome === 'CANCEL_REQUESTED';
  }

  /**
   * Handles soft silence / no-match events in continuous mode without breaking the session.
   */
  async handleSoftSilence(listeningToken?: string): Promise<void> {
    if (this.continuousMode && this.isCapturingRequested) {
      try {
        await this.speechEngine.startListening(this.currentLanguage, listeningToken);
        this.micState = 'CAPTURING';
      } catch (err) {
        Logger.warn('MicrophoneController', 'Error restarting capture after silence', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  async destroy(): Promise<void> {
    await this.stopCaptureAndAwait();
  }
}
