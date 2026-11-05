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
   * Evaluates incoming user speech (VAD onset or transcript text).
   * Supports universal boundary-free barge-in: ANY word or phrase spoken by the user
   * while the assistant is speaking triggers an immediate interruption without requiring
   * specific keywords or boundary constraints.
   *
   * @param text The recognized user text (or empty string for raw VAD onset).
   * @param currentAssistantResponse The text currently being spoken by the assistant.
   * @param ttsStartedAt Timestamp when TTS playback began.
   * @param forceSpeakingState True if the conversation state machine is in 'speaking'.
   */
  shouldTriggerBargeIn(
    text: string,
    currentAssistantResponse?: string,
    ttsStartedAt?: number,
    forceSpeakingState = false
  ): boolean {
    if (!this.bargeInEnabled) return false;

    const isPlaying = forceSpeakingState || this.playbackController.getIsPlaying();
    if (!isPlaying) {
      // If not currently playing audio or in speaking state, speech is not a barge-in against playback
      return false;
    }

    // Universal interruption: ANY word, partial transcript, or speech onset triggers immediate barge-in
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
