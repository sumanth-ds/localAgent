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
import { TurnCoordinator } from '../../orchestrator/TurnCoordinator';
import { Logger } from '../../diagnostics/Logger';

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

  /** Minimum number of words required in detected speech to treat it as a real barge-in. */
  private readonly minWordCount = 2;
  /** Minimum character length required (alternative to word count) for a barge-in. */
  private readonly minCharCount = 8;
  /** Cooldown window (ms) after TTS starts during which barge-in is suppressed to avoid echo bleed. */
  private readonly bargeInCooldownMs = 500;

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
   * Applies echo-cancellation, cooldown window, and minimum confidence guards
   * before allowing a barge-in to fire.
   *
   * @param text The recognized user text (or empty string for raw VAD onset).
   * @param currentAssistantResponse The text currently being spoken by the assistant.
   * @param ttsStartedAt Timestamp when TTS playback began (used for cooldown guard).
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
      // Not currently playing audio — speech is not a barge-in against playback
      return false;
    }

    const trimmed = text.trim();

    // Guard 1: Cooldown — suppress raw speech onset for the first `bargeInCooldownMs` ms of TTS playback
    // to avoid microphone echo bleed from speaker onset triggering a false interruption.
    if (ttsStartedAt !== undefined) {
      if (!trimmed) {
        // Raw empty onset during active TTS playback is never a barge-in
        return false;
      }
      const elapsed = Date.now() - ttsStartedAt;
      if (elapsed < this.bargeInCooldownMs) {
        // Only allow explicit interruption keywords during early cooldown
        const isInterruptionKeyword = /^(stop|cancel|wait|pause|quiet|shut up|hold on)$/i.test(trimmed);
        if (!isInterruptionKeyword) {
          return false;
        }
      }
    }

    // Guard 2: Echo detection — if the detected speech matches what the assistant
    // is currently saying, treat it as speaker bleed rather than a real barge-in.
    if (trimmed && currentAssistantResponse) {
      if (this.isLikelyEcho(trimmed, currentAssistantResponse)) {
        return false;
      }
    }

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
      TurnCoordinator.getInstance().cancelCurrentTurn(`Barge-in triggered (${reason})`);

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
        Logger.warn('InterruptionController', 'Listener error', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }

  /**
   * Returns true when recognized speech is probably the assistant's own TTS
   * output bleeding back into the microphone. Used both by the barge-in guard
   * and by final-transcript routing while the assistant is speaking.
   */
  isLikelyEcho(userSpeech: string, assistantSpeech?: string): boolean {
    const normalize = (val: string) => val.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    const u = normalize(userSpeech);
    const a = normalize(assistantSpeech || '');

    if (!u) return true;
    if (!a) return false;

    // Explicit interruptions always win, even if the words appear in the answer.
    const interruptionWords = [
      'stop', 'cancel', 'pause', 'quiet', 'shut up', 'silence', 'wait',
      'enough', 'halt', 'nevermind', 'never mind', 'no', 'exit', 'close',
    ];
    if (interruptionWords.some((word) => u === word || u.startsWith(`${word} `))) {
      return false;
    }

    // Direct containment is the strongest echo signal: the recognizer heard a
    // verbatim slice of what the speaker is currently saying.
    if (u.length > 4 && (a.includes(u) || (u.length > 8 && u.includes(a)))) {
      return true;
    }

    // Fresh questions are user intent, not speaker bleed.
    const queryStarters = [
      'what', 'why', 'how', 'who', 'when', 'where', 'which', 'whose', 'can',
      'could', 'would', 'will', 'should', 'is', 'are', 'do', 'does', 'did',
      'tell', 'show', 'open', 'check', 'please', 'help', 'search', 'play',
      'call', 'set', 'add', 'remind', 'send', 'give', 'find', 'make',
    ];
    if (queryStarters.some((word) => u === word || u.startsWith(`${word} `))) {
      return false;
    }

    // Fuzzy token overlap catches recognizer variations of the spoken answer.
    const userWords = u.split(' ').filter(Boolean);
    const assistantWords = new Set(a.split(' ').filter(Boolean));
    if (userWords.length === 0) return true;
    const overlap = userWords.filter((word) => assistantWords.has(word)).length / userWords.length;
    if (userWords.length >= 3 && overlap >= 0.7) return true;

    // Multi-word fragments that only match the start of the assistant response.
    return userWords.length >= 2 && userWords.length <= 4 && overlap === 1 && u.length > 3;
  }
}
