import {
  type VoiceState,
  type VoiceEvent,
  voiceReducer,
  mapInternalErrorToUserFacing,
  type UserFacingError,
} from '../../types/voiceSessionState';
function resolveSpeechEngine(): any {
  try {
     
    return require('./NativeSpeechEngine').NativeSpeechEngine.getInstance();
  } catch {
    return {
      setCallbacks: () => {},
      startListening: async () => true,
      stopListening: async () => true,
      stopSpeaking: async () => true,
      isCurrentlySpeaking: () => false,
    };
  }
}

function resolveTtsEngine(): any {
  try {
     
    return require('./LocalTTSEngine').LocalTTSEngine.getInstance();
  } catch {
    return {
      speak: async (_t: string, cb?: () => void) => {
        setTimeout(() => cb?.(), 50);
      },
      stop: async () => {},
      cancelStreamingSpeech: () => {},
      beginStreamingSpeech: () => {},
    };
  }
}
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
function isAudioFeedbackEnabled(): boolean {
  try {
     
    return require('../../state/useSettingsStore').useSettingsStore.getState().audioFeedbackEnabled ?? true;
  } catch {
    return true;
  }
}

export type VoiceStateListener = (state: VoiceState) => void;
export type UtteranceProcessor = (transcript: string, signal: AbortSignal) => Promise<string>;

/**
 * Authoritative controller for Kyvanta Voice Assistant.
 * Coordinates speech capture, LLM request cancellation, TTS playback, and UI state
 * using a single deterministic state machine.
 */
export class VoiceSessionController {
  private static instance: VoiceSessionController | null = null;
  private state: VoiceState = { status: 'idle' };
  private listeners = new Set<VoiceStateListener>();
  private activeRequestController: AbortController | null = null;
  private speechEngine = resolveSpeechEngine();
  private tts = resolveTtsEngine();
  private requestCounter = 0;
  private sessionCounter = 0;
  private continuousMode = true;
  private utteranceProcessor?: UtteranceProcessor;

  static getInstance(): VoiceSessionController {
    if (!this.instance) {
      this.instance = new VoiceSessionController();
    }
    return this.instance;
  }

  private constructor() {
    this.attachCallbacks();
    this.tts.beginStreamingSpeech?.();
  }

  private attachCallbacks(): void {
    const callbacks = {
      onPartialResult: (text: string) => this.handlePartialTranscript(text),
      onFinalResult: (text: string) => {
        void this.handleFinalTranscript(text, this.utteranceProcessor);
      },
      onError: (err: string) => {
        const lower = (err || '').toLowerCase();
        if (lower.includes('no speech') || lower.includes('no match') || lower.includes('timeout')) {
          if (this.state.status === 'listening' && this.continuousMode) {
            // Soft silence in continuous conversation: maintain listening without flashing error
            this.dispatch({ type: 'PARTIAL_TRANSCRIPT', text: '' });
            // Keep native microphone listening active
            void this.speechEngine.startListening().catch(() => {});
            return;
          }
        }
        this.handleError('SPEECH_ERROR', err);
      },
      onSpeechStarted: () => {
        // While speaking, the device's own speaker sound triggers raw VAD energy.
        // We only interrupt 'thinking' here. Speech during 'speaking' is validated against TTS echo in handlePartialTranscript.
        if (this.state.status === 'thinking') {
          void this.interruptAssistant('user_speech');
        }
      },
    };

    if (typeof (this.speechEngine as any).registerCallbacks === 'function') {
      (this.speechEngine as any).registerCallbacks(callbacks);
    } else {
      this.speechEngine.setCallbacks(callbacks);
    }
  }

  setUtteranceProcessor(processor: UtteranceProcessor): void {
    this.utteranceProcessor = processor;
  }

  getState(): VoiceState {
    return this.state;
  }

  subscribe(listener: VoiceStateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  dispatch(event: VoiceEvent): VoiceState {
    const prevState = this.state;
    const nextState = voiceReducer(prevState, event);
    this.state = nextState;

    if (prevState !== nextState) {
      // Synchronize with persistent Zustand store for reactive UI updates
      useVoiceSessionStore.getState().setVoiceState(nextState);
      this.notifyListeners();
    }

    return nextState;
  }

  private notifyListeners(): void {
    const currentState = this.state;
    this.listeners.forEach((listener) => {
      try {
        listener(currentState);
      } catch (e) {
        console.warn('[VoiceSessionController] Listener error:', e);
      }
    });
  }

  /**
   * Starts a new user-triggered voice session.
   */
  async startSession(continuous = true, targetLanguage?: string): Promise<boolean> {
    this.continuousMode = continuous;
    this.abortActiveRequest();
    this.attachCallbacks();

    const sessionId = `session-${Date.now()}-${++this.sessionCounter}`;
    this.dispatch({ type: 'START_SESSION', sessionId });

    const ok = await this.speechEngine.startListening(targetLanguage);
    if (!ok) {
      const err = mapInternalErrorToUserFacing('MIC_PERMISSION_ERROR', 'Microphone access denied or unavailable.');
      this.dispatch({
        type: 'ERROR',
        code: 'MIC_PERMISSION_ERROR',
        message: err.message,
        recoverable: err.recoverable,
      });
      return false;
    }

    return true;
  }

  /**
   * Ends the current voice session and releases all audio resources.
   */
  async endSession(): Promise<void> {
    this.abortActiveRequest();
    await Promise.all([
      this.speechEngine.stopListening().catch(() => {}),
      this.tts.stop().catch(() => {}),
    ]);
    this.dispatch({ type: 'END_SESSION' });
  }

  /**
   * Handles incoming partial speech transcripts while listening.
   * If speech arrives while speaking or thinking, triggers barge-in interruption.
   */
  handlePartialTranscript(text: string): void {
    if (this.state.status === 'speaking' || this.state.status === 'thinking') {
      const isSpeaking = typeof this.speechEngine.isCurrentlySpeaking === 'function' ? this.speechEngine.isCurrentlySpeaking() : false;
      const currentResponse = this.state.status === 'speaking' ? this.state.responseText : '';
      if (isSpeaking && typeof this.speechEngine.isLikelyTtsEcho === 'function' && this.speechEngine.isLikelyTtsEcho(text, currentResponse)) {
        // Discard speaker echo
        return;
      }
      void this.interruptAssistant('user_speech');
      return;
    }

    if (this.state.status === 'listening') {
      this.dispatch({ type: 'PARTIAL_TRANSCRIPT', text });
    }
  }

  /**
   * Handles completed user speech recognition.
   * Returns a fresh AbortController signal bound to this turn's requestId.
   */
  async handleFinalTranscript(
    text: string,
    processUtteranceHandler?: UtteranceProcessor
  ): Promise<void> {
    if (this.state.status !== 'listening') return;

    const trimmed = text.trim();
    if (!trimmed) {
      // If no speech was recognized, end or return to listening
      if (this.continuousMode) {
        this.dispatch({ type: 'PARTIAL_TRANSCRIPT', text: '' });
      } else {
        await this.endSession();
      }
      return;
    }

    this.abortActiveRequest();
    const requestId = `req-${Date.now()}-${++this.requestCounter}`;
    const controller = new AbortController();
    this.activeRequestController = controller;

    this.dispatch({
      type: 'FINAL_TRANSCRIPT',
      text: trimmed,
      requestId,
    });

    const handler = processUtteranceHandler || this.utteranceProcessor;
    if (handler) {
      try {
        const responseText = await handler(trimmed, controller.signal);
        const currentState = this.getState();
        if (!controller.signal.aborted && currentState.status === 'thinking' && currentState.requestId === requestId) {
          await this.handleResponseReady(responseText, requestId);
        }
      } catch (err: any) {
        if (!controller.signal.aborted) {
          this.handleError('INFERENCE_ERROR', err?.message || 'Processing failed');
        }
      }
    }
  }

  /**
   * Transitions to 'speaking' and begins audio playback of the assistant's answer.
   */
  async handleResponseReady(responseText: string, requestId?: string): Promise<void> {
    if (this.state.status !== 'thinking') return;
    const reqId = requestId || this.state.requestId;

    this.dispatch({
      type: 'RESPONSE_READY',
      text: responseText,
      requestId: reqId,
    });

    if (!isAudioFeedbackEnabled()) {
      if (this.continuousMode) {
        this.dispatch({ type: 'PLAYBACK_FINISHED', continueConversation: true });
        void this.speechEngine.startListening();
      } else {
        this.dispatch({ type: 'PLAYBACK_FINISHED', continueConversation: false });
      }
      return;
    }

    // Speak the response using the TTS engine
    await this.tts.speak(responseText, () => {
      this.handlePlaybackFinished();
    });
  }

  /**
   * Called when audio output completes. Re-arms listening if in continuous mode.
   */
  handlePlaybackFinished(): void {
    if (this.state.status !== 'speaking') return;

    this.dispatch({
      type: 'PLAYBACK_FINISHED',
      continueConversation: this.continuousMode,
    });

    const currentState = this.getState();
    if (this.continuousMode && currentState.status === 'listening') {
      void this.speechEngine.startListening();
    }
  }

  /**
   * Interrupts active speech output or thinking upon user speech or action.
   * Immediately stops audio playback, aborts ongoing inference, and resumes listening.
   */
  async interruptAssistant(reason: 'user_speech' | 'user_action' | 'system' = 'user_speech'): Promise<void> {
    if (this.state.status !== 'speaking' && this.state.status !== 'thinking') {
      return;
    }

    this.dispatch({
      type: 'INTERRUPTED',
      reason,
    });

    // 1. Immediately silence TTS output
    this.tts.cancelStreamingSpeech();
    await Promise.all([
      this.tts.stop().catch(() => {}),
      this.speechEngine.stopSpeaking().catch(() => {}),
    ]);

    // 2. Abort ongoing LLM inference / tool calls
    this.abortActiveRequest();

    // 3. Re-arm or keep microphone capture running for user input
    await this.speechEngine.startListening().catch(() => {});

    // 4. Complete transition from 'interrupted' to 'listening'
    this.dispatch({ type: 'MICROPHONE_READY' });
  }

  /**
   * Handles recoverable or terminal errors with human-friendly messaging.
   */
  handleError(code: string, rawMessage: string): void {
    const userFacing = mapInternalErrorToUserFacing(code, rawMessage);
    this.dispatch({
      type: 'ERROR',
      code,
      message: userFacing.message,
      recoverable: userFacing.recoverable,
    });
  }

  /**
   * Retries from an error state.
   */
  async retry(): Promise<void> {
    if (this.state.status !== 'error') return;

    const recoverable = this.state.recoverable;
    this.dispatch({ type: 'RETRY' });

    const currentState = this.getState();
    if (recoverable && currentState.status === 'listening') {
      await this.speechEngine.startListening().catch(() => {});
    }
  }

  private abortActiveRequest(): void {
    if (this.activeRequestController) {
      try {
        this.activeRequestController.abort();
      } catch {}
      this.activeRequestController = null;
    }
  }
}
