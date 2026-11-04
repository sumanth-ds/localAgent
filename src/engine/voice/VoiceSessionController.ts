import {
  type VoiceState,
  type VoiceEvent,
  voiceReducer,
  mapInternalErrorToUserFacing,
  type UserFacingError,
} from '../../types/voiceSessionState';

import { HybridSTTEngine, type TranscriptionResult } from './HybridSTTEngine';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';

const isNodeTestEnv = typeof process !== 'undefined' && Boolean(process.versions?.node) && !process.env.REACT_NATIVE_RUN;

function resolveSpeechEngine(): any {
  if (isNodeTestEnv) {
    return {
      setCallbacks: () => {},
      startListening: async () => true,
      stopListening: async () => true,
      stopSpeaking: async () => true,
      isCurrentlySpeaking: () => false,
    };
  }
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
  if (isNodeTestEnv) {
    return {
      speak: async (_t: string, cb?: () => void) => {
        setTimeout(() => cb?.(), 50);
      },
      stop: async () => {},
      cancelStreamingSpeech: () => {},
      beginStreamingSpeech: () => {},
    };
  }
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
  private followUpTimer?: ReturnType<typeof setTimeout>;
  private attentionTimer?: ReturnType<typeof setTimeout>;
  private endpointingTimer?: ReturnType<typeof setTimeout>;
  private lastTranscriptLength = 0;
  
  // Hybrid STT Engine for advanced quality
  private hybridSTT: HybridSTTEngine;
  private useHybridSTT = false; // Feature flag

  static getInstance(): VoiceSessionController {
    if (!this.instance) {
      this.instance = new VoiceSessionController();
    }
    return this.instance;
  }

  private constructor() {
    this.attachCallbacks();
    this.tts.beginStreamingSpeech?.();
    
    // Initialize Hybrid STT Engine
    this.hybridSTT = new HybridSTTEngine({
      sampleRate: 16000,
      enablePreprocessing: true,
      enableEnsemble: true,
      enableAccentAdaptation: true,
      enableSpeedAdaptation: true,
      enableContextAwareness: true,
      enableNoiseReduction: false, // Enable after learning noise profile
    });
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

  private clearFollowUpTimer(): void {
    if (this.followUpTimer) {
      clearTimeout(this.followUpTimer);
      this.followUpTimer = undefined;
    }
  }

  private clearAttentionTimer(): void {
    if (this.attentionTimer) {
      clearTimeout(this.attentionTimer);
      this.attentionTimer = undefined;
    }
  }

  private clearEndpointingTimer(): void {
    if (this.endpointingTimer) {
      clearTimeout(this.endpointingTimer);
      this.endpointingTimer = undefined;
    }
  }

  private playAttentionEarcon(): void {
    // Trigger haptic feedback (like "Hey Google" ding)
    if (!isNodeTestEnv) {
      try {
        const mod = 'expo-haptics';
        const Haptics = typeof require !== 'undefined' ? require(mod) : null;
        Haptics?.impactAsync?.(Haptics.ImpactFeedbackStyle?.Light).catch(() => {});
      } catch {}
    }
  }

  /**
   * Starts a new user-triggered voice session.
   * Implements Google Voice attention phase: 200-300ms earcon/haptic before listening.
   */
  async startSession(continuous = true, targetLanguage?: string): Promise<boolean> {
    this.clearFollowUpTimer();
    this.clearAttentionTimer();
    this.clearEndpointingTimer();
    this.continuousMode = continuous;
    this.abortActiveRequest();
    this.attachCallbacks();
    this.lastTranscriptLength = 0;

    const sessionId = `session-${Date.now()}-${++this.sessionCounter}`;
    
    // Phase 1: ATTENTION (Google Voice-style instant feedback)
    this.dispatch({ type: 'ATTENTION', sessionId });
    this.playAttentionEarcon();

    // Phase 2: Transition to LISTENING after 250ms (Google Voice timing)
    this.attentionTimer = setTimeout(() => {
      this.dispatch({ type: 'START_SESSION', sessionId });
    }, 250);

    const ok = await this.speechEngine.startListening(targetLanguage);
    if (!ok) {
      this.clearAttentionTimer();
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
    this.clearFollowUpTimer();
    this.clearAttentionTimer();
    this.clearEndpointingTimer();
    this.abortActiveRequest();
    await Promise.all([
      this.speechEngine.stopListening().catch(() => {}),
      this.tts.stop().catch(() => {}),
    ]);
    this.dispatch({ type: 'END_SESSION' });
  }

  /**
   * Handles incoming partial speech transcripts while listening.
   * Implements Google Voice behavior:
   * - Acoustic echo cancellation during TTS playback
   * - Dynamic endpointing detection (450ms silence threshold)
   * - Resumption detection if user continues speaking after pause
   */
  handlePartialTranscript(text: string): void {
    const trimmed = text.trim();

    // Barge-in detection with echo cancellation
    if (this.state.status === 'speaking' || this.state.status === 'thinking') {
      const isSpeaking = typeof this.speechEngine.isCurrentlySpeaking === 'function' ? this.speechEngine.isCurrentlySpeaking() : false;
      const currentResponse = this.state.status === 'speaking' ? this.state.responseText : '';
      const ttsStartTime = this.state.status === 'speaking' ? this.state.ttsStartedAt : 0;
      
      // Google Voice echo suppression: ignore transcripts within 500ms of TTS start
      if (isSpeaking && Date.now() - ttsStartTime < 500) {
        return;
      }

      // Fuzzy echo detection (if native method available)
      if (isSpeaking && typeof this.speechEngine.isLikelyTtsEcho === 'function' && this.speechEngine.isLikelyTtsEcho(trimmed, currentResponse)) {
        return;
      }

      // True user barge-in detected
      this.clearFollowUpTimer();
      void this.interruptAssistant('user_speech');
      return;
    }

    // Follow-up speech detection
    if (this.state.status === 'follow_up') {
      this.clearFollowUpTimer();
      if (trimmed) {
        this.dispatch({ type: 'FOLLOW_UP_SPEECH_DETECTED', text: trimmed });
      }
      return;
    }

    // Endpointing: detect speech resumption after pause
    if (this.state.status === 'endpointing') {
      const currentLength = trimmed.length;
      if (currentLength > this.lastTranscriptLength) {
        // User resumed speaking - cancel endpointing
        this.clearEndpointingTimer();
        this.lastTranscriptLength = currentLength;
        this.dispatch({ type: 'SPEECH_RESUMED' });
      }
      return;
    }

    // Standard listening mode
    if (this.state.status === 'listening' || this.state.status === 'attention') {
      const currentLength = trimmed.length;
      
      // Detect potential endpoint (Google Voice uses 450ms silence)
      if (currentLength > 0 && currentLength === this.lastTranscriptLength) {
        // Transcript hasn't changed - likely silence
        if (!this.endpointingTimer) {
          this.endpointingTimer = setTimeout(() => {
            if (this.state.status === 'listening') {
              this.dispatch({ type: 'ENDPOINT_DETECTED', text: trimmed });
              // Give 300ms for speculative intent matching before committing
              this.endpointingTimer = setTimeout(() => {
                void this.handleFinalTranscript(trimmed, this.utteranceProcessor);
              }, 300);
            }
          }, 450);
        }
      } else {
        // Speech continuing - reset endpoint detection
        this.clearEndpointingTimer();
        this.lastTranscriptLength = currentLength;
      }

      this.dispatch({ type: 'PARTIAL_TRANSCRIPT', text: trimmed });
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
    if (this.state.status !== 'listening' && this.state.status !== 'follow_up' && this.state.status !== 'endpointing') return;
    this.clearFollowUpTimer();
    this.clearEndpointingTimer();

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
      // Silent mode: skip audio but maintain conversational flow
      if (this.continuousMode) {
        this.dispatch({ type: 'PLAYBACK_FINISHED', continueConversation: true });
        void this.speechEngine.startListening();
        
        // Start follow-up grace period even in silent mode
        this.startFollowUpWindow();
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
   * Implements Google Voice silent follow-up window (4.5 seconds).
   */
  handlePlaybackFinished(): void {
    if (this.state.status !== 'speaking') return;

    this.clearFollowUpTimer();

    this.dispatch({
      type: 'PLAYBACK_FINISHED',
      continueConversation: this.continuousMode,
    });

    if (this.continuousMode) {
      const currentState = this.getState();
      if (currentState.status === 'follow_up') {
        void this.speechEngine.startListening().catch(() => {});
        this.startFollowUpWindow();
      }
    }
  }

  /**
   * Starts the Google Voice-style silent follow-up grace period.
   * Microphone stays active for 4.5 seconds, then quietly fades to idle.
   */
  private startFollowUpWindow(): void {
    this.clearFollowUpTimer();
    this.lastTranscriptLength = 0;

    // Silent listening window - no annoying prompts
    this.followUpTimer = setTimeout(() => {
      const state = this.getState();
      if (state.status === 'follow_up') {
        // Quiet fade to idle (Google Voice behavior)
        this.dispatch({ type: 'FOLLOW_UP_TIMEOUT' });
        void this.speechEngine.stopListening().catch(() => {});
      }
    }, 4500);
  }

  /**
   * Interrupts active speech output or thinking upon user speech or action.
   * Implements Google Voice smooth audio fade (150ms) instead of abrupt stop.
   */
  async interruptAssistant(reason: 'user_speech' | 'user_action' | 'system' = 'user_speech'): Promise<void> {
    this.clearFollowUpTimer();
    this.clearEndpointingTimer();
    if (this.state.status !== 'speaking' && this.state.status !== 'thinking') {
      return;
    }

    this.dispatch({
      type: 'INTERRUPTED',
      reason,
    });

    // 1. Smooth audio fade-out (Google Voice uses ~150ms linear fade)
    if (typeof this.tts.fadeOut === 'function') {
      await this.tts.fadeOut(150).catch(() => {});
    } else {
      this.tts.cancelStreamingSpeech();
      await this.tts.stop().catch(() => {});
    }
    await this.speechEngine.stopSpeaking().catch(() => {});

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

  /**
   * Enable/disable Hybrid STT Engine (feature flag)
   */
  setHybridSTTEnabled(enabled: boolean): void {
    this.useHybridSTT = enabled;
  }

  /**
   * Get Hybrid STT Engine instance for advanced configuration
   */
  getHybridSTT(): HybridSTTEngine {
    return this.hybridSTT;
  }

  /**
   * Process audio through Hybrid STT Engine
   * This can be called for batch processing or when using custom audio pipeline
   */
  async processAudioWithHybridSTT(
    audioChunk: Float32Array,
    language?: string
  ): Promise<TranscriptionResult> {
    let history: string[] = [];
    if (this.hybridSTT.getConfig().enableContextAwareness) {
      try {
        const { useConversationStore } = require('../../state/useConversationStore');
        history = useConversationStore.getState().activeMessages?.slice(-10).map((m: any) => m.text) || [];
      } catch {
        history = [];
      }
    }

    const now = new Date();
    const hour = now.getHours();
    let timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
    if (hour < 12) timeOfDay = 'morning';
    else if (hour < 17) timeOfDay = 'afternoon';
    else if (hour < 21) timeOfDay = 'evening';
    else timeOfDay = 'night';

    return await this.hybridSTT.transcribe({
      audioChunk,
      context: {
        history,
        timeOfDay,
        audioHistoryDuration: 0,
      },
      userProfile: this.hybridSTT.exportUserProfile(),
      language,
    });
  }

  /**
   * Start noise profile learning (call during app initialization)
   */
  startNoiseProfileLearning(): void {
    this.hybridSTT.startNoiseProfileLearning();
  }

  /**
   * Finalize noise profile and enable noise reduction
   */
  finalizeNoiseProfile(): void {
    this.hybridSTT.finalizeNoiseProfile();
  }
}
