/**
 * @file AudioSessionCoordinator.ts
 * @description Single authoritative owner of half-duplex audio session state,
 * monotonic listening tokens, session generations, deadlock-free serialized
 * transitions, and cancellable post-TTS settling delays.
 */

import { Logger } from '../../diagnostics/Logger';

export type AudioSessionState =
  | 'IDLE'
  | 'STARTING_LISTENING'
  | 'LISTENING'
  | 'PROCESSING'
  | 'ASSISTANT_SPEAKING'
  | 'SETTLING'
  | 'STOPPING';

export type MicShutdownOutcome =
  | 'CANCEL_REQUESTED'
  | 'LIFECYCLE_TERMINATED'
  | 'TIMEOUT'
  | 'FAILED';

export type PlaybackTerminalOutcome =
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED'
  | 'SUPERSEDED';

export interface AudioSessionCoordinatorOptions {
  settlingDelayMs?: number;
  stopTimeoutMs?: number;
  isAppActive?: () => boolean;
}

export class AudioSessionCoordinator {
  private static instance: AudioSessionCoordinator | null = null;

  private state: AudioSessionState = 'IDLE';
  private sessionGeneration = 0;
  private tokenCounter = 0;
  private activeListeningToken: string | null = null;
  private transitionQueue: Promise<unknown> = Promise.resolve();
  private settlingTimer: ReturnType<typeof setTimeout> | null = null;
  private settlingResolver: (() => void) | null = null;

  private settlingDelayMs: number;
  private stopTimeoutMs: number;
  private isAppActive: () => boolean;

  static getInstance(options?: AudioSessionCoordinatorOptions): AudioSessionCoordinator {
    if (!this.instance) {
      this.instance = new AudioSessionCoordinator(options);
    } else if (options) {
      this.instance.configure(options);
    }
    return this.instance;
  }

  constructor(options: AudioSessionCoordinatorOptions = {}) {
    this.settlingDelayMs = options.settlingDelayMs ?? 180;
    this.stopTimeoutMs = options.stopTimeoutMs ?? 600;
    this.isAppActive = options.isAppActive ?? (() => true);
  }

  configure(options: AudioSessionCoordinatorOptions): void {
    if (options.settlingDelayMs !== undefined) {
      this.settlingDelayMs = Math.max(0, options.settlingDelayMs);
    }
    if (options.stopTimeoutMs !== undefined) {
      this.stopTimeoutMs = Math.max(50, options.stopTimeoutMs);
    }
    if (options.isAppActive) {
      this.isAppActive = options.isAppActive;
    }
  }

  getState(): AudioSessionState {
    return this.state;
  }

  getSessionGeneration(): number {
    return this.sessionGeneration;
  }

  getActiveListeningToken(): string | null {
    return this.activeListeningToken;
  }

  /**
   * Strict token validation: requires an active LISTENING state and an exact
   * non-empty token match. Missing, expired, or mismatched tokens are rejected.
   */
  isAcceptingRecognitionEvent(token?: string | null): boolean {
    if (this.state !== 'LISTENING') return false;
    if (!token || !this.activeListeningToken) return false;
    return token === this.activeListeningToken;
  }

  /**
   * Urgent, immediate cancellation outside the transition queue.
   * Increments sessionGeneration, invalidates the active listening token,
   * and cancels any pending SETTLING delay so it can never restart the mic.
   */
  cancelPendingOperationsUrgent(): number {
    this.sessionGeneration += 1;
    this.activeListeningToken = null;
    this.clearSettlingTimer();
    return this.sessionGeneration;
  }

  private clearSettlingTimer(): void {
    if (this.settlingTimer) {
      clearTimeout(this.settlingTimer);
      this.settlingTimer = null;
    }
    if (this.settlingResolver) {
      const resolve = this.settlingResolver;
      this.settlingResolver = null;
      resolve();
    }
  }

  private enqueueTransition<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.transitionQueue.then(fn, fn);
    this.transitionQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  /**
   * Starts a listening session:
   * 1. Generates a new monotonic listening token.
   * 2. Enters STARTING_LISTENING (recognition callbacks not accepted yet).
   * 3. Awaits native startup confirmation.
   * 4. Re-validates sessionGeneration after await; aborts & stops mic if changed.
   * 5. Transitions to LISTENING on confirmed startup, or IDLE on failure.
   */
  beginListening(
    startMic: (token: string) => Promise<boolean>,
    stopMicOnAbort?: () => Promise<MicShutdownOutcome | boolean>
  ): Promise<string | null> {
    return this.enqueueTransition(() =>
      this.beginListeningInternal(startMic, stopMicOnAbort)
    );
  }

  private async beginListeningInternal(
    startMic: (token: string) => Promise<boolean>,
    stopMicOnAbort?: () => Promise<MicShutdownOutcome | boolean>
  ): Promise<string | null> {
    if (!this.isAppActive()) {
      this.activeListeningToken = null;
      this.state = 'IDLE';
      return null;
    }

    const gen = this.sessionGeneration;
    const token = `listen-${++this.tokenCounter}`;
    this.activeListeningToken = token;
    this.state = 'STARTING_LISTENING';

    let started = false;
    try {
      started = await startMic(token);
    } catch (err) {
      Logger.warn('AudioSessionCoordinator', 'startMic threw during beginListening', {
        error: err instanceof Error ? err.message : String(err),
      });
      started = false;
    }

    // Re-validate generation & token after await
    if (gen !== this.sessionGeneration || this.activeListeningToken !== token) {
      this.activeListeningToken = null;
      if (started && stopMicOnAbort) {
        await stopMicOnAbort().catch(() => 'FAILED' as const);
      }
      if (this.state === 'STARTING_LISTENING') {
        this.state = 'IDLE';
      }
      return null;
    }

    if (!started) {
      this.activeListeningToken = null;
      this.state = 'IDLE';
      return null;
    }

    this.state = 'LISTENING';
    return token;
  }

  /**
   * Invalidates the listening token immediately and stops microphone capture
   * before entering PROCESSING.
   */
  beginProcessing(
    stopMic: (timeoutMs: number) => Promise<MicShutdownOutcome>
  ): Promise<MicShutdownOutcome> {
    return this.enqueueTransition(() => this.beginProcessingInternal(stopMic));
  }

  private async beginProcessingInternal(
    stopMic: (timeoutMs: number) => Promise<MicShutdownOutcome>
  ): Promise<MicShutdownOutcome> {
    const gen = this.sessionGeneration;
    this.activeListeningToken = null;
    this.clearSettlingTimer();
    this.state = 'PROCESSING';

    const outcome = await this.stopMicSafely(stopMic);
    if (gen !== this.sessionGeneration) {
      return 'CANCEL_REQUESTED';
    }
    return outcome;
  }

  /**
   * Ensures microphone capture is shut down (not TIMED_OUT or FAILED) before
   * transitioning to ASSISTANT_SPEAKING. If shutdown fails or times out,
   * refuses to enter ASSISTANT_SPEAKING so TTS never starts over an active mic.
   */
  beginAssistantSpeaking(
    stopMic: (timeoutMs: number) => Promise<MicShutdownOutcome>
  ): Promise<{ allowed: boolean; shutdownOutcome: MicShutdownOutcome }> {
    return this.enqueueTransition(() => this.beginAssistantSpeakingInternal(stopMic));
  }

  private async beginAssistantSpeakingInternal(
    stopMic: (timeoutMs: number) => Promise<MicShutdownOutcome>
  ): Promise<{ allowed: boolean; shutdownOutcome: MicShutdownOutcome }> {
    const gen = this.sessionGeneration;
    this.activeListeningToken = null;
    this.clearSettlingTimer();

    const shutdownOutcome = await this.stopMicSafely(stopMic);

    if (gen !== this.sessionGeneration) {
      return { allowed: false, shutdownOutcome: 'CANCEL_REQUESTED' };
    }

    if (shutdownOutcome === 'TIMEOUT' || shutdownOutcome === 'FAILED') {
      Logger.warn('AudioSessionCoordinator', 'Refusing ASSISTANT_SPEAKING due to unsafe mic shutdown', {
        shutdownOutcome,
      });
      this.state = 'IDLE';
      return { allowed: false, shutdownOutcome };
    }

    this.state = 'ASSISTANT_SPEAKING';
    return { allowed: true, shutdownOutcome };
  }

  /**
   * Handles playback completion:
   * - Ignores stale completions if not in ASSISTANT_SPEAKING or if generation changed.
   * - If !continueConversation or !isSessionActive(), transitions directly to IDLE.
   * - Otherwise enters SETTLING for `settlingDelayMs` (cancellable by urgent stop),
   *   re-checks generation & foreground state, and calls beginListeningInternal directly
   *   (no queue re-entrancy deadlock).
   */
  finishSpeakingAndMaybeResume(options: {
    outcome: PlaybackTerminalOutcome;
    continueConversation: boolean;
    isSessionActive: () => boolean;
    startMic: (token: string) => Promise<boolean>;
    stopMicOnAbort?: () => Promise<MicShutdownOutcome | boolean>;
  }): Promise<string | null> {
    return this.enqueueTransition(() => this.finishSpeakingInternal(options));
  }

  private async finishSpeakingInternal(options: {
    outcome: PlaybackTerminalOutcome;
    continueConversation: boolean;
    isSessionActive: () => boolean;
    startMic: (token: string) => Promise<boolean>;
    stopMicOnAbort?: () => Promise<MicShutdownOutcome | boolean>;
  }): Promise<string | null> {
    const gen = this.sessionGeneration;

    if (this.state !== 'ASSISTANT_SPEAKING') {
      return null;
    }

    if (
      options.outcome === 'CANCELLED' ||
      options.outcome === 'SUPERSEDED' ||
      !options.continueConversation ||
      !options.isSessionActive()
    ) {
      this.activeListeningToken = null;
      this.state = 'IDLE';
      return null;
    }

    // Enter cancellable SETTLING phase
    this.state = 'SETTLING';
    if (this.settlingDelayMs > 0) {
      await new Promise<void>((resolve) => {
        this.settlingResolver = resolve;
        this.settlingTimer = setTimeout(() => {
          this.settlingTimer = null;
          this.settlingResolver = null;
          resolve();
        }, this.settlingDelayMs);
      });
    }

    // Re-validate generation, foreground, and session active state after settling delay
    if (
      gen !== this.sessionGeneration ||
      this.state !== 'SETTLING' ||
      !options.isSessionActive() ||
      !this.isAppActive()
    ) {
      this.activeListeningToken = null;
      if (this.state === 'SETTLING') {
        this.state = 'IDLE';
      }
      return null;
    }

    // Call internal non-enqueuing helper to avoid promise-queue deadlock
    return this.beginListeningInternal(options.startMic, options.stopMicOnAbort);
  }

  /**
   * Stops the session cleanly: immediately invalidates generation & settling timer,
   * then stops both mic and TTS inside the queue and transitions to IDLE.
   */
  stopSession(
    stopMic: (timeoutMs: number) => Promise<MicShutdownOutcome>,
    stopTts: () => Promise<void>
  ): Promise<void> {
    this.cancelPendingOperationsUrgent();
    return this.enqueueTransition(async () => {
      this.state = 'STOPPING';
      this.activeListeningToken = null;
      await Promise.all([
        this.stopMicSafely(stopMic),
        stopTts().catch((err) => {
          Logger.debug('AudioSessionCoordinator', 'stopTts during stopSession threw', {
            error: err instanceof Error ? err.message : String(err),
          });
        }),
      ]);
      this.state = 'IDLE';
    });
  }

  private async stopMicSafely(
    stopMic: (timeoutMs: number) => Promise<MicShutdownOutcome>
  ): Promise<MicShutdownOutcome> {
    try {
      return await stopMic(this.stopTimeoutMs);
    } catch (err) {
      Logger.warn('AudioSessionCoordinator', 'stopMic threw', {
        error: err instanceof Error ? err.message : String(err),
      });
      return 'FAILED';
    }
  }

  /** Test helper to reset singleton state between tests. */
  resetForTests(): void {
    this.cancelPendingOperationsUrgent();
    this.state = 'IDLE';
    this.activeListeningToken = null;
    this.transitionQueue = Promise.resolve();
  }
}
