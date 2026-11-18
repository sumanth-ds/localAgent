import {
  type VoiceState,
  type VoiceEvent,
  voiceReducer,
  mapInternalErrorToUserFacing,
  FOLLOW_UP_WINDOW_MS,
  LISTENING_INACTIVITY_TIMEOUT_MS,
} from '../../types/voiceSessionState';

import { HybridSTTEngine, type TranscriptionResult } from './HybridSTTEngine';
import { SentenceChunker } from './SentenceChunker';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useConversationStore } from '../../state/useConversationStore';
import { Logger } from '../diagnostics/Logger';
import {
  ResponseController,
  AudioPlaybackController,
  InterruptionController,
  MicrophoneController,
  type TTSEngineAdapter,
  type SpeechEngineAdapter,
} from './modular';

const isNodeTestEnv =
  typeof process !== 'undefined' &&
  Boolean(process.versions?.node) &&
  !process.env.REACT_NATIVE_RUN;

function resolveSpeechEngine(): SpeechEngineAdapter {
  if (isNodeTestEnv) {
    return {
      startListening: async () => true,
      stopListening: async () => true,
    };
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./NativeSpeechEngine').NativeSpeechEngine.getInstance();
  } catch (e) {
    Logger.debug('VoiceSessionController', 'resolveSpeechEngine fallback used', {
      error: e instanceof Error ? e.message : String(e),
    });
    return {
      startListening: async () => true,
      stopListening: async () => true,
    };
  }
}

function resolveTtsEngine(): TTSEngineAdapter {
  if (isNodeTestEnv) {
    return {
      speak: async (_t: string, cb?: () => void) => {
        setTimeout(() => cb?.(), 50);
      },
      stop: async () => {},
      cancelStreamingSpeech: () => {},
      beginStreamingSpeech: async () => {},
      enqueueStreamingSpeech: () => {},
      finishStreamingSpeech: () => {},
    };
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./LocalTTSEngine').LocalTTSEngine.getInstance();
  } catch (e) {
    Logger.debug('VoiceSessionController', 'resolveTtsEngine fallback used', {
      error: e instanceof Error ? e.message : String(e),
    });
    return {
      speak: async (_t: string, cb?: () => void) => {
        setTimeout(() => cb?.(), 50);
      },
      stop: async () => {},
      cancelStreamingSpeech: () => {},
      beginStreamingSpeech: async () => {},
      enqueueStreamingSpeech: () => {},
      finishStreamingSpeech: () => {},
    };
  }
}
function isAudioFeedbackEnabled(): boolean {
  try {
    return useSettingsStore.getState().audioFeedbackEnabled ?? true;
  } catch (e) {
    Logger.debug('VoiceSessionController', 'isAudioFeedbackEnabled fallback used', {
      error: e instanceof Error ? e.message : String(e),
    });
    return true;
  }
}

export type VoiceStateListener = (state: VoiceState) => void;
/**
 * Receives incremental text (tokens or fragments) for the turn currently being
 * generated. The controller converts these into sentences and starts speaking
 * as soon as the first phrase is complete, instead of waiting for the whole
 * answer.
 */
export type UtteranceChunkHandler = (chunk: string) => void;
export type UtteranceProcessor = (
  transcript: string,
  signal: AbortSignal,
  onChunk: UtteranceChunkHandler
) => Promise<string>;

interface ActiveTurnStream {
  requestId: string;
  queue: string[];
  starting: boolean;
  started: boolean;
  startPromise: Promise<void> | null;
}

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
  private inactivityTimer?: ReturnType<typeof setTimeout>;
  private playbackWatchdog?: ReturnType<typeof setTimeout>;
  /** In-flight barge-in transition. A final result must wait for it so it is not aborted by its own interruption. */
  private interruptionTask: Promise<void> | null = null;
  private lastTranscriptLength = 0;
  private lastFinalTranscript = '';
  private lastFinalAt = 0;
  /** Live streaming turn so TTS can begin before the full answer is generated. */
  private activeTurnStream: ActiveTurnStream | null = null;
  /** Text accumulated for the current spoken response (used for echo detection). */
  private activeResponseText = '';
  private currentLanguage?: string;
  private rearmAttempts = 0;
  private callbacksAttached = false;
  /** Timestamp set when the state machine transitions to 'speaking'. Used to enforce barge-in cooldown. */
  private ttsPlaybackStartedAt: number | null = null;

  // Hybrid STT Engine for advanced quality
  private hybridSTT: HybridSTTEngine;
  private useHybridSTT = false; // Feature flag

  private responseController = ResponseController.getInstance();
  private playbackController = AudioPlaybackController.getInstance(this.tts);
  private interruptionController = InterruptionController.getInstance(
    this.playbackController,
    this.responseController
  );
  private microphoneController = MicrophoneController.getInstance(this.speechEngine);

  static getInstance(): VoiceSessionController {
    if (!this.instance) {
      this.instance = new VoiceSessionController();
    }
    return this.instance;
  }

  private constructor() {
    this.attachCallbacks();
    this.playbackController.setEngine(this.tts);
    this.microphoneController.setEngine(this.speechEngine);

    // Guaranteed playback completion wiring via AudioPlaybackController
    this.playbackController.onPlaybackComplete((event) => {
      if (event.completedNaturally) {
        this.handlePlaybackFinished(event.responseId);
      }
    });

    // If the native TTS driver fails to start, do not strand the session in 'speaking'.
    this.playbackController.onPlaybackError((responseId) => {
      if (this.state.status === 'speaking') {
        this.handlePlaybackFinished(responseId);
      }
    });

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
    if (this.callbacksAttached) return;
    this.callbacksAttached = true;

    const callbacks = {
      onPartialResult: (text: string) => this.handlePartialTranscript(text),
      onFinalResult: (text: string) => {
        void this.handleFinalTranscript(text, this.utteranceProcessor);
      },
      onError: (err: string) => {
        const lower = (err || '').toLowerCase();
        const isSoft =
          lower.includes('no speech') ||
          lower.includes('no match') ||
          lower.includes('timeout') ||
          lower.includes('cancel') ||
          lower.includes('aborted');

        if (isSoft) {
          switch (this.state.status) {
            case 'idle':
              // A late silence event after the session already closed — never surface it.
              return;
            case 'speaking':
            case 'thinking':
              // Stopping capture for TTS routinely emits a soft cancel event. Ignore it.
              return;
            case 'follow_up':
              // The grace window expired without speech: quietly return to idle.
              this.clearFollowUpTimer();
              this.clearInactivityTimer();
              this.dispatch({ type: 'FOLLOW_UP_TIMEOUT' });
              void this.microphoneController.stopCapture().catch((err: unknown) => {
                Logger.debug('VoiceSessionController', 'stopCapture on follow-up timeout threw', {
                  error: err instanceof Error ? err.message : String(err),
                });
              });
              return;
            case 'attention':
            case 'listening':
              if (this.continuousMode) {
                // Keep the conversation open without flashing an error.
                this.armInactivityTimer(LISTENING_INACTIVITY_TIMEOUT_MS);
                void this.microphoneController.handleSoftSilence();
                return;
              }
              break;
            default:
              break;
          }
        }

        // Recognition errors cannot invalidate an in-flight or finished turn.
        if (
          this.state.status === 'speaking' ||
          this.state.status === 'thinking' ||
          this.state.status === 'idle'
        ) {
          return;
        }
        this.handleError('SPEECH_ERROR', err);
      },
      onSpeechStarted: () => {
        // Only interrupt if in 'thinking' state (before TTS audio begins).
        // While 'speaking', audio is playing through the device speaker; acoustic energy onset
        // is NOT an interruption. Only recognized words or user taps can interrupt.
        if (this.state.status === 'thinking') {
          void this.interruptAssistant('user_speech');
        }
      },
    };

    const engineWithBargeIn = this.speechEngine as unknown as {
      registerCallbacks?: (cb: unknown) => void;
      setCallbacks?: (cb: unknown) => void;
      onBargeIn?: (cb: () => void) => void;
    };
    if (typeof engineWithBargeIn.registerCallbacks === 'function') {
      engineWithBargeIn.registerCallbacks(callbacks);
    } else {
      engineWithBargeIn.setCallbacks?.(callbacks);
    }

    if (typeof engineWithBargeIn.onBargeIn === 'function') {
      engineWithBargeIn.onBargeIn(() => {
        if (this.state.status === 'speaking' || this.state.status === 'thinking') {
          void this.interruptAssistant('user_speech');
        }
      });
    }

    if (!isNodeTestEnv) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require('../../../modules/expo-voice-service/src');
        const emitter = mod.eventEmitter || mod.default;
        emitter?.addListener?.('onBargeInTriggered', () => {
          if (this.state.status === 'speaking' || this.state.status === 'thinking') {
            void this.interruptAssistant('user_speech');
          }
        });
      } catch (e) {
        Logger.debug(
          'VoiceSessionController',
          'expo-voice-service barge-in listener registration failed',
          {
            error: e instanceof Error ? e.message : String(e),
          }
        );
      }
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
        Logger.warn('VoiceSessionController', 'Listener error', {
          error: e instanceof Error ? e.message : String(e),
        });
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

  private clearInactivityTimer(): void {
    if (this.inactivityTimer) {
      clearTimeout(this.inactivityTimer);
      this.inactivityTimer = undefined;
    }
  }

  private clearPlaybackWatchdog(): void {
    if (this.playbackWatchdog) {
      clearTimeout(this.playbackWatchdog);
      this.playbackWatchdog = undefined;
    }
  }

  /**
   * Safety net for sentence-streaming playback. If the native TTS driver drops
   * its completion event the session must still leave `speaking` instead of
   * looking like it is talking forever.
   */
  private armPlaybackWatchdog(responseId: string, text: string): void {
    this.clearPlaybackWatchdog();
    const wordCount = text.split(/\s+/).filter(Boolean).length;
    const estimatedMs = Math.max(60000, (wordCount / 1.2) * 1000 + 15000);
    this.playbackWatchdog = setTimeout(() => {
      this.playbackWatchdog = undefined;
      if (this.state.status === 'speaking' && this.state.requestId === responseId) {
        Logger.warn(
          'VoiceSessionController',
          `Playback watchdog fired for ${responseId}; recovering to listening`
        );
        this.cancelStreamingPlayback();
        this.handlePlaybackFinished(responseId);
      }
    }, estimatedMs);
  }

  private cancelStreamingPlayback(): void {
    try {
      this.tts.cancelStreamingSpeech?.();
    } catch (e) {
      Logger.debug('VoiceSessionController', 'cancelStreamingSpeech error', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  /**
   * Splits an assistant response into speakable sentences so playback (and the
   * on-screen transcription) advances sentence by sentence instead of dumping
   * the whole answer at once.
   */
  private splitIntoSentences(text: string): string[] {
    const normalized = text.replace(/\s+/g, ' ').trim();
    if (!normalized) return [];

    const parts = normalized.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) ?? [normalized];
    const sentences: string[] = [];

    for (const part of parts) {
      const sentence = part.trim();
      if (!sentence) continue;
      if (sentence.length <= 220) {
        sentences.push(sentence);
        continue;
      }
      // Long run-on: break at natural clause boundaries so audio starts sooner.
      const clauses = sentence.match(/[^,;:]+[,;:]*/g) ?? [sentence];
      let chunk = '';
      for (const clause of clauses) {
        if (chunk && (chunk + clause).length > 180) {
          sentences.push(chunk.trim());
          chunk = clause;
        } else {
          chunk += clause;
        }
      }
      if (chunk.trim()) sentences.push(chunk.trim());
    }

    return sentences.length > 0 ? sentences : [normalized];
  }

  private canStreamSpeech(): boolean {
    return (
      typeof this.tts.beginStreamingSpeech === 'function' &&
      typeof this.tts.enqueueStreamingSpeech === 'function' &&
      typeof this.tts.finishStreamingSpeech === 'function'
    );
  }

  private appendResponseText(sentence: string): void {
    this.activeResponseText = this.activeResponseText
      ? `${this.activeResponseText} ${sentence}`
      : sentence;
  }

  private clearActiveTurnStream(): void {
    this.activeTurnStream = null;
    this.activeResponseText = '';
  }

  /**
   * Accepts an incremental fragment from the utterance processor. The first
   * complete phrase flips the session into `speaking` and starts TTS right away;
   * later fragments are appended to the same playback queue.
   */
  private handleStreamedChunk(stream: ActiveTurnStream, chunk: string): void {
    if (this.activeTurnStream !== stream) return;
    const state = this.state;
    if (state.status !== 'thinking' && state.status !== 'speaking') return;
    if (state.requestId !== stream.requestId) return;

    if (state.status === 'thinking') {
      stream.queue.push(chunk);
      if (!stream.starting && !stream.started && this.canStreamSpeech()) {
        stream.starting = true;
        stream.startPromise = this.startStreamedPlayback(stream);
      }
      return;
    }

    // Already speaking: keep the queue and the visible transcript in step.
    this.appendResponseText(chunk);
    this.tts.enqueueStreamingSpeech?.(chunk);
    useVoiceSessionStore.getState().setStreamingResponse(this.activeResponseText);
  }

  private async startStreamedPlayback(stream: ActiveTurnStream): Promise<void> {
    const requestId = stream.requestId;
    try {
      // Prepare playback while still in `thinking`; nothing is audible until a
      // sentence is enqueued below.
      await this.tts.beginStreamingSpeech?.(() => this.handlePlaybackFinished(requestId));
    } catch (err) {
      Logger.warn('VoiceSessionController', 'Early streaming TTS failed; falling back', {
        error: err instanceof Error ? err.message : String(err),
      });
      stream.starting = false;
      stream.started = false;
      stream.startPromise = null;
      return;
    } finally {
      stream.starting = false;
    }

    // The turn may have been interrupted (or replaced) while the engine warmed up.
    const state = this.state;
    if (
      this.activeTurnStream !== stream ||
      state.status !== 'thinking' ||
      state.requestId !== requestId
    ) {
      this.cancelStreamingPlayback();
      return;
    }

    const queued = stream.queue.splice(0);
    for (const sentence of queued) this.appendResponseText(sentence);

    this.ttsPlaybackStartedAt = Date.now();
    this.dispatch({
      type: 'RESPONSE_READY',
      text: this.activeResponseText,
      requestId,
    });
    stream.started = true;

    // Keep capture live during playback for barge-in; not on the critical path.
    void this.microphoneController.ensureCapture(this.currentLanguage).catch(() => false);

    for (const sentence of queued) this.tts.enqueueStreamingSpeech?.(sentence);
    this.armPlaybackWatchdog(requestId, this.activeResponseText || queued.join(' '));
  }

  /**
   * Guards an open microphone turn from staying live forever when the user
   * walks away. Any real speech resets this window.
   */
  private armInactivityTimer(durationMs = LISTENING_INACTIVITY_TIMEOUT_MS): void {
    this.clearInactivityTimer();
    this.inactivityTimer = setTimeout(() => {
      const status = this.state.status;
      if (
        status === 'listening' ||
        status === 'attention' ||
        status === 'endpointing' ||
        status === 'follow_up' ||
        status === 'interrupted'
      ) {
        this.clearFollowUpTimer();
        this.dispatch({ type: 'INACTIVITY_TIMEOUT' });
        void this.microphoneController.stopCapture().catch((err: unknown) => {
          Logger.debug('VoiceSessionController', 'stopCapture on inactivity timeout threw', {
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }
    }, durationMs);
  }

  private playAttentionEarcon(): void {
    // Trigger haptic feedback (like "Hey Google" ding)
    if (!isNodeTestEnv) {
      try {
        const mod = 'expo-haptics';
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const Haptics = typeof require !== 'undefined' ? require(mod) : null;
        Haptics?.impactAsync?.(Haptics.ImpactFeedbackStyle?.Light).catch((err: unknown) => {
          Logger.debug('VoiceSessionController', 'impactAsync failed', {
            error: err instanceof Error ? err.message : String(err),
          });
        });
      } catch (e) {
        Logger.debug('VoiceSessionController', 'Haptics earcon error', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  }

  /**
   * Starts a new user-triggered voice session.
   * Implements Google Voice attention phase: 200-300ms earcon/haptic before listening.
   */
  async startSession(continuous = true, targetLanguage?: string): Promise<boolean> {
    // A second tap while the session is already starting/listening should not
    // reset the state machine or discard live speech.
    if (
      this.state.status === 'attention' ||
      this.state.status === 'listening' ||
      this.state.status === 'endpointing' ||
      this.state.status === 'follow_up' ||
      this.state.status === 'interrupted'
    ) {
      this.continuousMode = continuous;
      return this.resumeListening(targetLanguage);
    }

    // Starting a fresh session while the assistant is mid-turn should barge in
    // cleanly rather than layering a new attention phase over live audio.
    if (this.state.status === 'speaking' || this.state.status === 'thinking') {
      this.continuousMode = continuous;
      if (targetLanguage) this.currentLanguage = targetLanguage;
      await this.interruptAssistant('system');
      return true;
    }

    this.clearFollowUpTimer();
    this.clearAttentionTimer();
    this.clearEndpointingTimer();
    this.clearInactivityTimer();
    this.clearPlaybackWatchdog();
    this.cancelStreamingPlayback();
    this.continuousMode = continuous;
    this.abortActiveRequest();
    this.lastTranscriptLength = 0;
    this.lastFinalTranscript = '';
    this.lastFinalAt = 0;
    this.ttsPlaybackStartedAt = null;
    this.currentLanguage = targetLanguage;
    this.rearmAttempts = 0;

    const sessionId = `session-${Date.now()}-${++this.sessionCounter}`;

    // Phase 1: ATTENTION (Google Voice-style instant feedback)
    this.dispatch({ type: 'ATTENTION', sessionId });
    this.playAttentionEarcon();

    // Phase 2: Transition to LISTENING after 250ms (Google Voice timing)
    this.attentionTimer = setTimeout(() => {
      this.dispatch({ type: 'START_SESSION', sessionId });
    }, 250);

    const ok = await this.microphoneController.startCapture(targetLanguage);
    if (!ok) {
      this.clearAttentionTimer();
      const err = mapInternalErrorToUserFacing(
        'MIC_PERMISSION_ERROR',
        'Microphone access denied or unavailable.'
      );
      this.dispatch({
        type: 'ERROR',
        code: 'MIC_PERMISSION_ERROR',
        message: err.message,
        recoverable: err.recoverable,
      });
      return false;
    }

    this.armInactivityTimer(LISTENING_INACTIVITY_TIMEOUT_MS);
    return true;
  }

  /**
   * Restarts audio capture without resetting the current turn. Used when the
   * app returns from the background or when a tap lands during an open turn.
   */
  async resumeListening(targetLanguage?: string): Promise<boolean> {
    if (targetLanguage) this.currentLanguage = targetLanguage;

    const status = this.state.status;
    if (status === 'speaking' || status === 'thinking') {
      await this.interruptAssistant('system');
      return true;
    }

    if (
      status === 'listening' ||
      status === 'attention' ||
      status === 'endpointing' ||
      status === 'follow_up' ||
      status === 'interrupted'
    ) {
      const ok = await this.microphoneController.ensureCapture(this.currentLanguage);
      if (ok) {
        // 'interrupted' is a transient barge-in state; complete the transition
        // so subsequent final transcripts are accepted by the reducer.
        if (status === 'interrupted') {
          this.dispatch({ type: 'MICROPHONE_READY' });
        }
        this.armInactivityTimer(
          status === 'follow_up' ? FOLLOW_UP_WINDOW_MS : LISTENING_INACTIVITY_TIMEOUT_MS
        );
        if (status === 'follow_up') this.startFollowUpWindow();
      }
      return ok;
    }

    return this.startSession(true, this.currentLanguage);
  }

  /**
   * Submits an already-recognized utterance (e.g. from the Android assistant
   * invocation) through the same turn pipeline used by the microphone.
   */
  async submitUtterance(text: string): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;

    // A recognized invocation can land while the assistant is still mid-turn.
    // Barge in before routing the utterance so the new turn is not mixed with
    // stale audio or an in-flight LLM request.
    if (this.state.status === 'speaking' || this.state.status === 'thinking') {
      await this.interruptAssistant('system');
    }

    if (
      this.state.status !== 'listening' &&
      this.state.status !== 'follow_up' &&
      this.state.status !== 'endpointing' &&
      this.state.status !== 'attention' &&
      this.state.status !== 'interrupted'
    ) {
      this.clearFollowUpTimer();
      this.clearAttentionTimer();
      this.clearEndpointingTimer();
      this.clearInactivityTimer();
      this.abortActiveRequest();
      this.continuousMode = true;
      this.lastTranscriptLength = 0;

      const sessionId = `session-${Date.now()}-${++this.sessionCounter}`;
      this.dispatch({ type: 'ATTENTION', sessionId });
      this.dispatch({ type: 'START_SESSION', sessionId });
    }

    await this.handleFinalTranscript(trimmed, this.utteranceProcessor);
  }

  /**
   * Ends the current voice session and releases all audio resources.
   */
  async endSession(): Promise<void> {
    this.clearFollowUpTimer();
    this.clearAttentionTimer();
    this.clearEndpointingTimer();
    this.clearInactivityTimer();
    this.clearPlaybackWatchdog();
    this.cancelStreamingPlayback();
    this.abortActiveRequest();
    await Promise.all([
      this.microphoneController.stopCapture().catch((err: unknown) => {
        Logger.debug('VoiceSessionController', 'stopCapture on endSession threw', {
          error: err instanceof Error ? err.message : String(err),
        });
      }),
      this.tts.stop().catch((err: unknown) => {
        Logger.debug('VoiceSessionController', 'tts.stop on endSession threw', {
          error: err instanceof Error ? err.message : String(err),
        });
      }),
    ]);
    this.lastTranscriptLength = 0;
    this.lastFinalTranscript = '';
    this.lastFinalAt = 0;
    this.ttsPlaybackStartedAt = null;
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

    // Barge-in while speaking or thinking: apply echo and cooldown guards before interrupting
    if (this.state.status === 'speaking' || this.state.status === 'thinking') {
      if (!trimmed) return;
      // A trailing partial from the utterance we just finalized is not a new turn.
      if (this.state.status === 'thinking' && this.lastFinalTranscript) {
        const lowerTrimmed = trimmed.toLowerCase();
        const lowerLast = this.lastFinalTranscript.toLowerCase();
        if (
          lowerTrimmed === lowerLast ||
          (lowerTrimmed.length >= 3 && lowerLast.startsWith(lowerTrimmed))
        ) {
          return;
        }
      }
      this.clearFollowUpTimer();
      const currentAssistantText =
        this.activeResponseText ||
        ('responseText' in this.state
          ? (this.state as { responseText?: string }).responseText
          : undefined);
      const shouldBarge = this.interruptionController.shouldTriggerBargeIn(
        trimmed,
        currentAssistantText,
        this.ttsPlaybackStartedAt ?? undefined,
        this.state.status === 'speaking'
      );
      if (this.state.status === 'thinking' || shouldBarge) {
        void this.interruptAssistant('user_speech', trimmed);
      }
      return;
    }

    // Follow-up speech detection: the assistant just finished, keep the turn alive.
    if (this.state.status === 'follow_up') {
      if (!trimmed) return;
      this.clearFollowUpTimer();
      this.dispatch({ type: 'FOLLOW_UP_SPEECH_DETECTED', text: trimmed });
      this.armInactivityTimer(LISTENING_INACTIVITY_TIMEOUT_MS);
      return;
    }

    // Endpointing: detect speech resumption after pause
    if (this.state.status === 'endpointing') {
      const currentLength = trimmed.length;
      if (currentLength > 0 && currentLength !== this.lastTranscriptLength) {
        // User resumed speaking - cancel endpointing
        this.clearEndpointingTimer();
        this.lastTranscriptLength = currentLength;
        this.dispatch({ type: 'SPEECH_RESUMED' });
        this.dispatch({ type: 'PARTIAL_TRANSCRIPT', text: trimmed });
        this.armInactivityTimer(LISTENING_INACTIVITY_TIMEOUT_MS);
      }
      return;
    }

    // Standard listening mode (interrupted is included so speech captured during
    // the barge-in transition is not dropped).
    if (
      this.state.status === 'listening' ||
      this.state.status === 'attention' ||
      this.state.status === 'interrupted'
    ) {
      const currentLength = trimmed.length;

      if (currentLength > 0) {
        this.armInactivityTimer(LISTENING_INACTIVITY_TIMEOUT_MS);
      }

      // Fallback endpointing only when the native recognizer has stopped
      // updating the transcript. Native final results normally win this race.
      if (currentLength > 0 && currentLength === this.lastTranscriptLength) {
        if (!this.endpointingTimer) {
          this.endpointingTimer = setTimeout(() => {
            const status = this.state.status;
            if (status !== 'listening' && status !== 'attention') return;
            this.dispatch({ type: 'ENDPOINT_DETECTED', text: trimmed });
            // Give the native recognizer a short grace period to deliver its
            // own final result before committing the last partial transcript.
            this.endpointingTimer = setTimeout(() => {
              if (this.state.status === 'endpointing') {
                void this.handleFinalTranscript(trimmed, this.utteranceProcessor);
              }
            }, 300);
          }, 900);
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
    const trimmedInput = text.trim();

    // Barge-in path: a final result can arrive while the assistant is still
    // thinking or speaking (the mic stays live during playback). Treat a
    // non-echo final exactly like a new user turn: stop the audio, cancel the
    // stale response, and continue with this transcript.
    if (this.state.status === 'speaking' || this.state.status === 'thinking') {
      if (!trimmedInput) return;

      const status = this.state.status;
      const assistantText =
        status === 'speaking' ? this.activeResponseText || this.state.responseText : '';
      const isDuplicateOfCurrentTurn =
        status === 'thinking' &&
        Boolean(this.lastFinalTranscript) &&
        trimmedInput.toLowerCase() === this.lastFinalTranscript.toLowerCase();
      const isEcho =
        isDuplicateOfCurrentTurn ||
        (status === 'speaking' &&
          this.interruptionController.isLikelyEcho(trimmedInput, assistantText));

      if (isEcho) {
        // Speaker bleed, not a new question: keep speaking, but make sure the
        // recognizer is still armed so a real barge-in can be heard.
        if (status === 'speaking') {
          void this.microphoneController.ensureCapture(this.currentLanguage).catch(() => false);
        }
        return;
      }

      await this.interruptAssistant('user_speech', trimmedInput);
    }

    // A barge-in detected from a partial transcript may still be mid-flight
    // when the final result lands. Wait for it so the fresh turn is not
    // cancelled by the tail end of its own interruption.
    if (this.state.status === 'interrupted' && this.interruptionTask) {
      await this.interruptionTask.catch((err: unknown) => {
        Logger.debug('VoiceSessionController', 'interruptionTask threw', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }

    if (
      this.state.status !== 'listening' &&
      this.state.status !== 'follow_up' &&
      this.state.status !== 'endpointing' &&
      this.state.status !== 'attention' &&
      this.state.status !== 'interrupted'
    ) {
      return;
    }
    this.clearFollowUpTimer();
    this.clearEndpointingTimer();
    this.clearInactivityTimer();

    const trimmed = text.trim();
    if (!trimmed) {
      // If no speech was recognized, keep the conversation open (continuous)
      // or close it cleanly for single-shot invocations.
      if (this.continuousMode) {
        this.armInactivityTimer(LISTENING_INACTIVITY_TIMEOUT_MS);
      } else {
        await this.endSession();
      }
      return;
    }

    // Guard against duplicate final results from the native recognizer.
    const now = Date.now();
    if (
      trimmed.toLowerCase() === this.lastFinalTranscript.toLowerCase() &&
      now - this.lastFinalAt < 1500
    ) {
      return;
    }
    this.lastFinalTranscript = trimmed;
    this.lastFinalAt = now;
    this.lastTranscriptLength = 0;

    this.abortActiveRequest();
    const token = this.responseController.startNewResponse(
      'sessionId' in this.state ? this.state.sessionId : `session-${Date.now()}`
    );
    const requestId = token.responseId;
    this.activeRequestController = token.abortController;

    this.dispatch({
      type: 'FINAL_TRANSCRIPT',
      text: trimmed,
      requestId,
    });

    // Stream the response: as soon as the model emits a complete phrase, speak
    // it instead of waiting for the full generation to finish.
    const stream: ActiveTurnStream = {
      requestId,
      queue: [],
      starting: false,
      started: false,
      startPromise: null,
    };
    this.activeTurnStream = stream;
    this.activeResponseText = '';
    const chunker = new SentenceChunker((sentence) => this.handleStreamedChunk(stream, sentence));

    const handler = processUtteranceHandler || this.utteranceProcessor;
    if (handler) {
      try {
        const responseText = await handler(trimmed, token.abortController.signal, (chunk: string) =>
          chunker.appendToken(chunk)
        );
        chunker.flush();
        if (stream.startPromise) {
          await stream.startPromise.catch((err: unknown) => {
            Logger.debug('VoiceSessionController', 'stream.startPromise threw', {
              error: err instanceof Error ? err.message : String(err),
            });
          });
        }
        const currentState = this.getState();
        const isThisTurn =
          (currentState.status === 'thinking' || currentState.status === 'speaking') &&
          currentState.requestId === requestId;
        if (
          !token.abortController.signal.aborted &&
          this.responseController.validateAsyncResult(requestId) &&
          isThisTurn
        ) {
          if (responseText && responseText.trim()) {
            await this.handleResponseReady(responseText, requestId);
          } else if (currentState.status === 'thinking') {
            // Nothing to say (aborted/empty turn): return to listening instead
            // of leaving the session stuck in 'thinking'.
            await this.returnToListening();
          }
        }
      } catch (err: unknown) {
        if (stream.started || stream.starting) {
          this.cancelStreamingPlayback();
        }
        this.clearActiveTurnStream();
        if (!token.abortController.signal.aborted) {
          this.handleError(
            'INFERENCE_ERROR',
            err instanceof Error ? err.message : 'Processing failed'
          );
        }
      }
    } else {
      this.clearActiveTurnStream();
      await this.returnToListening();
    }
  }

  /**
   * Recovers from an empty/aborted response by re-arming the microphone
   * without speaking anything.
   */
  private async returnToListening(): Promise<void> {
    this.clearActiveTurnStream();
    if (this.state.status !== 'thinking') return;
    this.dispatch({ type: 'INTERRUPTED', reason: 'system' });
    const ok = await this.microphoneController
      .ensureCapture(this.currentLanguage)
      .catch(() => false);
    if (!ok) {
      this.dispatch({ type: 'INACTIVITY_TIMEOUT' });
      return;
    }
    this.dispatch({ type: 'MICROPHONE_READY' });
    this.armInactivityTimer(LISTENING_INACTIVITY_TIMEOUT_MS);
  }

  /**
   * Transitions to 'speaking' and begins audio playback of the assistant's answer.
   */
  async handleResponseReady(responseText: string, requestId?: string): Promise<void> {
    const cleanResponse = responseText.trim();
    const stream = this.activeTurnStream;
    const reqId = requestId || ('requestId' in this.state ? this.state.requestId : undefined);

    // The response was already being spoken while it streamed in. Just publish
    // the final text and let the queue drain naturally.
    if (stream && reqId && stream.requestId === reqId) {
      if (stream.startPromise) {
        await stream.startPromise.catch((err: unknown) => {
          Logger.debug(
            'VoiceSessionController',
            'stream.startPromise in handleResponseReady threw',
            {
              error: err instanceof Error ? err.message : String(err),
            }
          );
        });
      }
      const streamedState = this.state;
      if (
        stream.started &&
        streamedState.status === 'speaking' &&
        streamedState.requestId === reqId
      ) {
        if (cleanResponse) {
          this.activeResponseText = cleanResponse;
          useVoiceSessionStore.getState().setStreamingResponse(cleanResponse);
        }
        this.armPlaybackWatchdog(reqId, this.activeResponseText || cleanResponse);
        this.activeTurnStream = null;
        this.tts.finishStreamingSpeech?.();
        return;
      }
      // The stream never became audible (engine error / interruption): fall
      // through and play the completed response normally.
      this.clearActiveTurnStream();
    }

    if (this.state.status !== 'thinking') return;
    if (!reqId) return;

    if (!cleanResponse) {
      await this.returnToListening();
      return;
    }

    this.activeResponseText = cleanResponse;

    this.dispatch({
      type: 'RESPONSE_READY',
      text: cleanResponse,
      requestId: reqId,
    });

    // Record when TTS playback begins so barge-in cooldown can be enforced
    this.ttsPlaybackStartedAt = Date.now();

    if (!isAudioFeedbackEnabled()) {
      // Silent mode: skip audio but maintain conversational flow
      if (this.continuousMode) {
        this.dispatch({ type: 'PLAYBACK_FINISHED', continueConversation: true });
        void this.rearmListening();
      } else {
        this.dispatch({ type: 'PLAYBACK_FINISHED', continueConversation: false });
      }
      return;
    }

    // Keep the microphone live during playback so the user can barge in at any
    // word (Siri / Google Assistant behaviour). Echo detection in the
    // interruption path filters the assistant's own voice bleeding back in.
    await this.microphoneController.ensureCapture(this.currentLanguage).catch(() => false);

    // A barge-in may land while the microphone is being re-armed.
    const armedState = this.getState();
    if (armedState.status !== 'speaking' || armedState.requestId !== reqId) {
      this.clearPlaybackWatchdog();
      return;
    }

    this.armPlaybackWatchdog(reqId, cleanResponse);

    if (this.canStreamSpeech()) {
      try {
        // Speak and display one sentence at a time so the transcript tracks
        // the voice instead of revealing the whole answer at once.
        await this.tts.beginStreamingSpeech?.(() => this.handlePlaybackFinished(reqId));
        const streamingState = this.getState();
        if (streamingState.status !== 'speaking' || streamingState.requestId !== reqId) {
          this.clearPlaybackWatchdog();
          this.cancelStreamingPlayback();
          return;
        }
        for (const sentence of this.splitIntoSentences(cleanResponse)) {
          this.tts.enqueueStreamingSpeech?.(sentence);
        }
        this.tts.finishStreamingSpeech?.();
      } catch (err) {
        Logger.warn('VoiceSessionController', 'Streaming TTS failed, falling back', {
          error: err instanceof Error ? err.message : String(err),
        });
        this.clearPlaybackWatchdog();
        await this.playbackController.play(cleanResponse, { responseId: reqId });
      }
      return;
    }

    // Engines without streaming support still get the guaranteed-completion
    // playback controller watchdog.
    await this.playbackController.play(cleanResponse, { responseId: reqId });
  }

  /**
   * Called when audio output completes. Re-arms listening if in continuous mode.
   * Keeps the microphone open for the Google Voice-style follow-up window.
   */
  handlePlaybackFinished(finishedResponseId?: string): void {
    if (this.state.status !== 'speaking') return;
    // Guard against stale completion events from earlier turns
    if (finishedResponseId && this.state.requestId !== finishedResponseId) {
      return;
    }

    this.clearPlaybackWatchdog();
    this.clearFollowUpTimer();
    this.clearActiveTurnStream();
    useVoiceSessionStore.getState().setCurrentSpokenSentence('');

    this.dispatch({
      type: 'PLAYBACK_FINISHED',
      continueConversation: this.continuousMode,
    });

    if (this.continuousMode) {
      const currentState = this.getState();
      if (currentState.status === 'follow_up') {
        void this.rearmListening();
      }
    }
  }

  /**
   * Restarts native capture for the follow-up window. Retries once so a
   * transient recognizer/service failure does not silently kill the
   * conversation.
   */
  private async rearmListening(): Promise<boolean> {
    const ok = await this.microphoneController
      .ensureCapture(this.currentLanguage)
      .catch(() => false);
    if (!ok) {
      this.rearmAttempts += 1;
      if (this.rearmAttempts <= 1) {
        await new Promise((resolve) => setTimeout(resolve, 300));
        const retried = await this.microphoneController
          .ensureCapture(this.currentLanguage)
          .catch(() => false);
        if (retried) {
          this.rearmAttempts = 0;
          this.startFollowUpWindow();
          return true;
        }
      }
      // Could not reopen the mic: close the turn instead of pretending to listen.
      this.clearFollowUpTimer();
      this.clearInactivityTimer();
      if (this.state.status === 'follow_up' || this.state.status === 'listening') {
        this.dispatch({ type: 'INACTIVITY_TIMEOUT' });
      }
      return false;
    }

    this.rearmAttempts = 0;
    this.startFollowUpWindow();
    return true;
  }

  /**
   * Starts the Google Voice-style silent follow-up grace period.
   * The microphone stays active for {@link FOLLOW_UP_WINDOW_MS}, then quietly
   * fades to idle if the user says nothing.
   */
  private startFollowUpWindow(): void {
    this.clearFollowUpTimer();
    this.clearInactivityTimer();
    this.lastTranscriptLength = 0;

    // Silent listening window - no annoying prompts
    this.followUpTimer = setTimeout(() => {
      const state = this.getState();
      if (state.status === 'follow_up') {
        // Quiet fade to idle (Google Voice behavior)
        this.dispatch({ type: 'FOLLOW_UP_TIMEOUT' });
        void this.microphoneController.stopCapture().catch((err: unknown) => {
          Logger.debug('VoiceSessionController', 'stopCapture in followUpWindow threw', {
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }
    }, FOLLOW_UP_WINDOW_MS);
  }

  /**
   * Interrupts active speech output or thinking upon user speech or action.
   * Implements Google Voice smooth audio fade (150ms) instead of abrupt stop.
   */
  async interruptAssistant(
    reason: 'user_speech' | 'user_action' | 'system' = 'user_speech',
    initialTranscript = ''
  ): Promise<void> {
    const task = this.runInterruption(reason, initialTranscript);
    this.interruptionTask = task;
    try {
      await task;
    } finally {
      if (this.interruptionTask === task) {
        this.interruptionTask = null;
      }
    }
  }

  private async runInterruption(
    reason: 'user_speech' | 'user_action' | 'system',
    initialTranscript: string
  ): Promise<void> {
    this.clearFollowUpTimer();
    this.clearEndpointingTimer();
    this.clearPlaybackWatchdog();
    if (this.state.status !== 'speaking' && this.state.status !== 'thinking') {
      return;
    }

    const previousStatus = this.state.status;
    // Reset TTS start timestamp since playback is being interrupted
    this.ttsPlaybackStartedAt = null;
    // Allow the user to repeat the same phrase after a barge-in.
    this.lastFinalTranscript = '';
    this.lastFinalAt = 0;
    this.clearActiveTurnStream();

    this.dispatch({
      type: 'INTERRUPTED',
      reason,
    });

    // Sentence-streaming playback bypasses AudioPlaybackController, so the
    // queue must be cancelled explicitly before the interruption sequence.
    this.cancelStreamingPlayback();

    // 1. Delegate barge-in audio stopping and response cancellation to modular controllers
    await this.interruptionController.triggerBargeIn(previousStatus, reason);
    this.abortActiveRequest();
    await this.tts.stop().catch((err: unknown) => {
      Logger.debug('VoiceSessionController', 'tts.stop in interruptAssistant threw', {
        error: err instanceof Error ? err.message : String(err),
      });
    });

    // 2. Re-arm or keep microphone capture running for user input
    await this.microphoneController.ensureCapture(this.currentLanguage).catch(() => false);

    // 3. Complete transition from 'interrupted' to 'listening'. Newer partials
    // may already have arrived while the mic was re-arming; never overwrite
    // their longer transcript with the stale barge-in fragment.
    const afterCapture = this.getState();
    if (afterCapture.status === 'interrupted') {
      this.dispatch({ type: 'MICROPHONE_READY' });
      if (initialTranscript) {
        this.dispatch({ type: 'PARTIAL_TRANSCRIPT', text: initialTranscript });
      }
    } else if (
      initialTranscript &&
      afterCapture.status === 'listening' &&
      !afterCapture.transcript
    ) {
      this.dispatch({ type: 'PARTIAL_TRANSCRIPT', text: initialTranscript });
    }

    this.armInactivityTimer(LISTENING_INACTIVITY_TIMEOUT_MS);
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
      await this.microphoneController.ensureCapture(this.currentLanguage).catch(() => false);
      this.armInactivityTimer(LISTENING_INACTIVITY_TIMEOUT_MS);
    }
  }

  private abortActiveRequest(): void {
    this.clearActiveTurnStream();
    this.responseController.cancelCurrentResponse('Aborted active request');
    if (this.activeRequestController) {
      try {
        this.activeRequestController.abort();
      } catch (e) {
        Logger.debug('VoiceSessionController', 'activeRequestController abort error', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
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
        history =
          useConversationStore
            .getState()
            .activeMessages?.slice(-10)
            .map((m: { text?: string }) => m.text || '') || [];
      } catch (e) {
        Logger.debug('VoiceSessionController', 'Contextual conversation history query threw', {
          error: e instanceof Error ? e.message : String(e),
        });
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
