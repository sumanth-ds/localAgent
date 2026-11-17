/**
 * @file MicrophoneController.ts
 * @description Modular controller managing microphone capture lifecycle, continuous
 * monitoring during playback for barge-in, and auto-recovery from recognizer timeouts.
 */

import { Logger } from '../../diagnostics/Logger';

export interface SpeechEngineAdapter {
  startListening: (language?: string) => Promise<boolean>;
  stopListening: () => Promise<boolean>;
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

  /**
   * Starts or resumes microphone capture for speech recognition and VAD.
   */
  async startCapture(language?: string): Promise<boolean> {
    this.isCapturingRequested = true;
    this.currentLanguage = language;
    this.micState = 'STARTING';

    try {
      const started = await this.speechEngine.startListening(language);
      if (started) {
        this.micState = 'CAPTURING';
      } else {
        this.micState = 'ERROR';
      }
      return started;
    } catch (err) {
      Logger.warn('MicrophoneController', 'Error starting capture', {
        error: err instanceof Error ? err.message : String(err),
      });
      this.micState = 'ERROR';
      return false;
    }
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
   * Stops microphone capture.
   */
  async stopCapture(): Promise<boolean> {
    this.isCapturingRequested = false;
    this.micState = 'INACTIVE';
    try {
      return await this.speechEngine.stopListening();
    } catch (err) {
      Logger.warn('MicrophoneController', 'Error stopping capture', {
        error: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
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
