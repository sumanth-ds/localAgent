/**
 * @file MicrophoneController.ts
 * @description Modular controller managing microphone capture lifecycle, continuous
 * monitoring during playback for barge-in, and auto-recovery from recognizer timeouts.
 */

import { Logger } from '../../diagnostics/Logger';
import { AudioFeedbackManager } from '../AudioFeedbackManager';

export interface SpeechEngineAdapter {
  startListening: (language?: string) => Promise<boolean>;
  stopListening: () => Promise<boolean>;
  getState?: () => string;
  checkPermission?: () => Promise<boolean>;
}

export type MicState =
  | 'INACTIVE'
  | 'CHECKING_PERMISSION'
  | 'STARTING'
  | 'CAPTURING'
  | 'STOPPING'
  | 'ERROR';

export class MicrophoneController {
  private static instance: MicrophoneController | null = null;
  private speechEngine: SpeechEngineAdapter;
  private feedbackManager: AudioFeedbackManager;
  private micState: MicState = 'INACTIVE';
  private continuousMode = true;
  private currentLanguage?: string;
  private isCapturingRequested = false;
  private sessionCounter = 0;
  private activeSessionId: number | null = null;
  private opQueue: Promise<unknown> = Promise.resolve();

  static getInstance(speechEngine?: SpeechEngineAdapter): MicrophoneController {
    if (!this.instance) {
      this.instance = new MicrophoneController(speechEngine);
    } else if (speechEngine) {
      this.instance.setEngine(speechEngine);
    }
    return this.instance;
  }

  constructor(
    speechEngine?: SpeechEngineAdapter,
    feedbackManager = AudioFeedbackManager.getInstance()
  ) {
    this.speechEngine = speechEngine || this.resolveDefaultEngine();
    this.feedbackManager = feedbackManager;
  }

  private enqueueOp<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.opQueue.then(operation, operation);
    this.opQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  getActiveSessionId(): number | null {
    return this.activeSessionId;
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

  /**
   * Starts or resumes microphone capture for speech recognition and VAD.
   * Serialized with stopCapture and guarded by monotonic session IDs.
   */
  async startCapture(language?: string): Promise<boolean> {
    const sessionId = ++this.sessionCounter;
    this.activeSessionId = sessionId;
    this.isCapturingRequested = true;
    this.currentLanguage = language;

    return this.enqueueOp(async () => {
      if (this.activeSessionId !== sessionId || !this.isCapturingRequested) {
        return false;
      }

      if (typeof this.speechEngine.checkPermission === 'function') {
        this.micState = 'CHECKING_PERMISSION';
        const permitted = await this.speechEngine.checkPermission().catch(() => false);
        if (!permitted || this.activeSessionId !== sessionId || !this.isCapturingRequested) {
          this.micState = permitted ? 'INACTIVE' : 'ERROR';
          this.activeSessionId = null;
          this.isCapturingRequested = false;
          return false;
        }
      }

      this.micState = 'STARTING';
      try {
        await this.feedbackManager.prepareMicStart();
        if (this.activeSessionId !== sessionId || !this.isCapturingRequested) {
          this.micState = 'INACTIVE';
          return false;
        }
        const started = await this.speechEngine.startListening(language);
        if (this.activeSessionId !== sessionId || !this.isCapturingRequested) {
          if (started) {
            await this.speechEngine.stopListening().catch(() => false);
          }
          this.micState = 'INACTIVE';
          return false;
        }
        this.micState = started ? 'CAPTURING' : 'ERROR';
        if (!started) {
          this.activeSessionId = null;
          this.isCapturingRequested = false;
        }
        return started;
      } catch (err) {
        Logger.warn('MicrophoneController', 'Error starting capture', {
          error: err instanceof Error ? err.message : String(err),
        });
        this.micState = 'ERROR';
        this.activeSessionId = null;
        this.isCapturingRequested = false;
        return false;
      }
    });
  }

  /**
   * Ensures the microphone is actively monitoring during assistant playback
   * so that barge-in can be reliably detected.
   */
  async ensureMonitoringForBargeIn(language?: string): Promise<void> {
    this.isCapturingRequested = true;
    if (language) this.currentLanguage = language;

    // Check if the underlying engine is currently capturing
    const state = typeof this.speechEngine.getState === 'function' ? this.speechEngine.getState() : '';
    if (state !== 'LISTENING' && state !== 'RECORDING') {
      try {
        await this.speechEngine.startListening(this.currentLanguage);
        this.micState = 'CAPTURING';
      } catch (err) {
        Logger.warn('MicrophoneController', 'Error re-arming mic for barge-in', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  /**
   * Starts capture only when the recognizer is not already live. Re-starting a
   * live recognizer tears down the Android session (and can drop the words the
   * user just started speaking), so barge-in and follow-up re-arming use this
   * instead of {@link startCapture}.
   */
  async ensureCapture(language?: string): Promise<boolean> {
    if (language) this.currentLanguage = language;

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

    return this.startCapture(this.currentLanguage);
  }

  /**
   * Stops microphone capture and invalidates any pending start session.
   */
  async stopCapture(): Promise<boolean> {
    this.isCapturingRequested = false;
    this.activeSessionId = null;
    this.micState = 'STOPPING';
    return this.enqueueOp(async () => {
      try {
        await this.feedbackManager.notifyMicStop();
        const stopped = await this.speechEngine.stopListening();
        this.micState = 'INACTIVE';
        return stopped;
      } catch (err) {
        Logger.warn('MicrophoneController', 'Error stopping capture', {
          error: err instanceof Error ? err.message : String(err),
        });
        this.micState = 'INACTIVE';
        return false;
      }
    });
  }

  async destroy(): Promise<void> {
    await this.stopCapture();
  }

  /**
   * Handles soft silence / no-match events in continuous mode without breaking the session.
   */
  async handleSoftSilence(): Promise<void> {
    if (this.continuousMode && this.isCapturingRequested) {
      try {
        await this.speechEngine.startListening(this.currentLanguage);
        this.micState = 'CAPTURING';
      } catch (err) {
        Logger.warn('MicrophoneController', 'Error restarting capture after silence', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
}
