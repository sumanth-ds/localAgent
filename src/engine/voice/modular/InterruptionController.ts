/**
 * @file InterruptionController.ts
 * @description Modular controller for coordinating user barge-in and conversational interruption.
 *
 * Coordinates:
 * 1. Immediate termination of audio output (via AudioPlaybackController).
 * 2. Invalidation and cancellation of in-flight LLM/tool generation (via ResponseController).
 * 3. Echo-cancellation check to ensure the device doesn't interrupt itself from speaker bleed.
 * 4. Immediate state machine transition to LISTENING to capture the user's speech.
 */

import { AudioPlaybackController } from './AudioPlaybackController';
import { ResponseController } from './ResponseController';

export interface InterruptionEvent {
  interruptedFrom: 'speaking' | 'thinking';
  reason: 'user_speech' | 'user_action' | 'system';
  cancelledResponseId?: string | null;
  timestamp: number;
}

export type InterruptionListener = (event: InterruptionEvent) => void;

export class InterruptionController {
  private static instance: InterruptionController | null = null;
  private playbackController: AudioPlaybackController;
  private responseController: ResponseController;
  private isInterruptionActive = false;
  private listeners = new Set<InterruptionListener>();
  private bargeInEnabled = true;

  static getInstance(
    playbackController?: AudioPlaybackController,
    responseController?: ResponseController
  ): InterruptionController {
    if (!this.instance) {
      this.instance = new InterruptionController(playbackController, responseController);
    }
    return this.instance;
  }

  constructor(
    playbackController?: AudioPlaybackController,
    responseController?: ResponseController
  ) {
    this.playbackController = playbackController || AudioPlaybackController.getInstance();
    this.responseController = responseController || ResponseController.getInstance();
  }

  setBargeInEnabled(enabled: boolean): void {
    this.bargeInEnabled = enabled;
  }

  isBargeInActive(): boolean {
    return this.isInterruptionActive;
  }

  /**
   * Evaluates incoming user speech (VAD or partial transcript) to determine
   * if a legitimate barge-in should be triggered.
   *
   * @param text The recognized user text (or empty string for raw VAD onset).
   * @param currentAssistantResponse The text currently being spoken by the assistant.
   * @param ttsStartedAt Timestamp when TTS playback began.
   */
  shouldTriggerBargeIn(
    text: string,
    currentAssistantResponse: string,
    ttsStartedAt: number
  ): boolean {
    if (!this.bargeInEnabled) return false;

    const trimmed = text.trim();
    const isPlaying = this.playbackController.getIsPlaying();

    if (!isPlaying) {
      // If not currently playing audio, speech is not a barge-in against playback
      return false;
    }

    // Google Voice echo suppression: suppress raw audio pulses within 350ms of TTS start
    if (Date.now() - ttsStartedAt < 350 && trimmed.length === 0) {
      return false;
    }

    // Check for high-priority interruption keywords that ALWAYS trigger barge-in
    const interruptionKeywords = [
      'stop', 'cancel', 'pause', 'quiet', 'shut up', 'silence', 'wait',
      'hold on', 'enough', 'halt', 'nevermind', 'never mind', 'hey agent',
      'no', 'exit', 'close', 'change', 'wrong'
    ];
    const lower = trimmed.toLowerCase();
    if (interruptionKeywords.some((w) => lower === w || lower.startsWith(w + ' '))) {
      return true;
    }

    // Common query starters that signal the user is speaking a new command
    const queryStarters = [
      'what', 'why', 'how', 'who', 'when', 'where', 'which', 'can', 'could',
      'would', 'will', 'is', 'are', 'do', 'does', 'did', 'tell', 'show',
      'open', 'check', 'please', 'help', 'search', 'play', 'call', 'set'
    ];
    if (queryStarters.some((w) => lower.startsWith(w + ' '))) {
      return true;
    }

    // If text was recognized and is not an echo of the assistant's own response
    if (trimmed.length > 0) {
      const isEcho = this.isLikelyEcho(trimmed, currentAssistantResponse);
      return !isEcho;
    }

    // Raw VAD onset after the initial 350ms echo suppression window
    return true;
  }

  /**
   * Executes the full barge-in sequence:
   * 1. Stops audio playback immediately with a rapid smooth fadeout.
   * 2. Cancels the active response generation and aborts any ongoing LLM inference.
   * 3. Dispatches the interruption event to registered listeners.
   */
  async triggerBargeIn(
    interruptedFrom: 'speaking' | 'thinking',
    reason: 'user_speech' | 'user_action' | 'system' = 'user_speech'
  ): Promise<InterruptionEvent> {
    this.isInterruptionActive = true;
    const currentResponseId = this.responseController.getCurrentResponse()?.responseId || null;

    try {
      // 1. Immediately cancel response token & abort in-flight LLM/tool calls
      this.responseController.cancelCurrentResponse(`Barge-in triggered (${reason})`);

      // 2. Smoothly fade out / stop assistant audio output (100ms rapid fade)
      await this.playbackController.fadeOut(100);
    } finally {
      this.isInterruptionActive = false;
    }

    const event: InterruptionEvent = {
      interruptedFrom,
      reason,
      cancelledResponseId: currentResponseId,
      timestamp: Date.now(),
    };

    this.notifyListeners(event);
    return event;
  }

  onInterruption(listener: InterruptionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notifyListeners(event: InterruptionEvent): void {
    this.listeners.forEach((listener) => {
      try {
        listener(event);
      } catch (err) {
        console.warn('[InterruptionController] Listener error:', err);
      }
    });
  }

  private isLikelyEcho(userSpeech: string, assistantSpeech: string): boolean {
    const normalize = (val: string) => val.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
    const u = normalize(userSpeech);
    const a = normalize(assistantSpeech);

    if (!u || !a) return false;

    // Direct containment check
    if (a.includes(u) && u.length > 5) {
      return true;
    }

    return false;
  }
}
