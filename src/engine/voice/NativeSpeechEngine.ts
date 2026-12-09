import { Logger } from '../diagnostics/Logger';
import { AudioFeedbackManager } from './AudioFeedbackManager';

interface NativeEventEmitterLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  addListener: (event: string, cb: (...args: any[]) => void) => { remove?: () => void };
}

interface ExpoVoiceServiceContract extends Partial<NativeEventEmitterLike> {
  startSpeechRecognition?: (lang?: string, listeningSessionId?: string) => Promise<boolean | void>;
  startPcmCapture?: (listeningSessionId?: string) => Promise<boolean | void>;
  stopPcmCapture?: () => Promise<string | boolean | void>;
  startVoiceCapture?: () => Promise<boolean | void>;
  stopVoiceCapture?: () => Promise<void>;
  cancelSpeechRecognition?: () => Promise<string | boolean | void>;
  stopSpeechRecognition?: () => Promise<string | boolean | void>;
  isSTTAvailable?: () => boolean;
  stopSpeaking?: () => Promise<boolean>;
  isSpeaking?: () => boolean;
  speak?: (text: string, rate?: number, pitch?: number, queueMode?: number) => Promise<boolean>;
  [key: string]: unknown;
}

interface PermissionsAndroidLike {
  requestMultiple: (perms: string[]) => Promise<Record<string, string>>;
  request: (perm: string, dialog?: unknown) => Promise<string>;
  check: (perm: string) => Promise<boolean>;
  PERMISSIONS: Record<string, string>;
  RESULTS: Record<string, string>;
}

let PermissionsAndroid: PermissionsAndroidLike | null = null;
let Platform: { OS: string } = { OS: 'android' };
const isNodeTestEnv = typeof process !== 'undefined' && Boolean(process.versions?.node) && !process.env.REACT_NATIVE_RUN;
if (!isNodeTestEnv) {
  try {
    const modName = 'react-native';
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const RN = typeof require !== 'undefined' ? require(modName) : null;
    if (RN) {
      PermissionsAndroid = RN.PermissionsAndroid;
      Platform = RN.Platform;
    }
  } catch (e) {
    Logger.debug('NativeSpeechEngine', 'react-native module load skipped in test env', {
      error: e instanceof Error ? e.message : String(e),
    });
  }
}
let ExpoVoiceService: ExpoVoiceServiceContract | null = null;
let eventEmitter: NativeEventEmitterLike | null = null;
if (!isNodeTestEnv) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../../../modules/expo-voice-service/src');
    ExpoVoiceService = mod.default || mod;
    eventEmitter = mod.eventEmitter;
  } catch (e) {
    Logger.debug('NativeSpeechEngine', 'expo-voice-service load skipped in test env', {
      error: e instanceof Error ? e.message : String(e),
    });
  }
}
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useSpeechPreferencesStore } from '../../state/useSpeechPreferencesStore';
import { SherpaSpeechEngine } from './SherpaSpeechEngine';
import type { STTState, STTCallbacks } from '../../types/voice';
import type { MicShutdownOutcome } from './modular/AudioSessionCoordinator';

export type { STTState, STTCallbacks };

export class NativeSpeechEngine {
  private static instance: NativeSpeechEngine | null = null;
  private state: STTState = 'IDLE';
  private callbacks: STTCallbacks = {};
  private callbackListeners = new Set<STTCallbacks>();
  private activeSubscriptions: { remove?: () => void }[] = [];
  private isSpeaking = false;
  private currentTtsText = '';
  private ttsCompletionListeners = new Set<() => void>();
  private ttsProgressListeners = new Set<() => void>();
  private bargeInListeners = new Set<() => void>();
  private isQueuedSpeechActive = false;
  /** Validation copy of coordinator-owned listening session token. */
  private activeListeningSessionId: string | null = null;
  private activeBackend: 'none' | 'sherpa' | 'android' = 'none';

  private isValidListeningEvent(listeningSessionId?: string): boolean {
    if (!listeningSessionId || !this.activeListeningSessionId) {
      return false;
    }
    return listeningSessionId === this.activeListeningSessionId;
  }

  private constructor() {
    this.setupEventListeners();
  }

  static getInstance(): NativeSpeechEngine {
    if (!this.instance) {
      this.instance = new NativeSpeechEngine();
    }
    return this.instance;
  }

  private setupEventListeners() {
    const emitter: NativeEventEmitterLike | null =
      ExpoVoiceService?.addListener && typeof ExpoVoiceService.addListener === 'function'
        ? (ExpoVoiceService as NativeEventEmitterLike)
        : eventEmitter;
    if (!emitter || typeof emitter.addListener !== 'function') return;

    try {
      this.activeSubscriptions.push(
        emitter.addListener('onSpeechReady', (data?: { listeningSessionId?: string }) => {
          if (!this.isValidListeningEvent(data?.listeningSessionId)) return;
          this.setState('LISTENING');
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onSpeechStart', (data?: { listeningSessionId?: string }) => {
          if (!this.isValidListeningEvent(data?.listeningSessionId)) return;
          this.setState('RECORDING');
          this.notifySpeechStarted(data?.listeningSessionId);
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onSpeechEndpoint', (data?: { listeningSessionId?: string }) => {
          if (!this.isValidListeningEvent(data?.listeningSessionId)) return;
          if (this.state !== 'IDLE') {
            this.setState('PROCESSING');
            this.notifySpeechEnded(data?.listeningSessionId);
          }
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener(
          'onAudioPcmChunk',
          (data: { samples?: number[]; rms?: number; listeningSessionId?: string }) => {
            if (this.activeBackend !== 'sherpa' || !this.isValidListeningEvent(data?.listeningSessionId)) {
              return;
            }
            if (this.state !== 'IDLE' && typeof data?.rms === 'number') {
              const normalized = Math.max(0.1, Math.min(1.0, (data.rms + 2) / 10));
              useAudioVisualizerStore.getState().setAudioMetrics(normalized);
            }
            if (Array.isArray(data?.samples) && data.samples.length > 0) {
              void SherpaSpeechEngine.getInstance().processAudioChunk(
                data.samples,
                data.listeningSessionId
              );
            }
          }
        )
      );

      this.activeSubscriptions.push(
        emitter.addListener('onSpeechRms', (data: { rms?: number; listeningSessionId?: string }) => {
          if (!this.isValidListeningEvent(data?.listeningSessionId)) return;
          if (this.state !== 'IDLE' && data && typeof data.rms === 'number') {
            // Normalize RMS dB (-2 to 10 typical Android range) to 0.0 - 1.0 for visualizer
            const normalized = Math.max(0.1, Math.min(1.0, (data.rms + 2) / 10));
            useAudioVisualizerStore.getState().setAudioMetrics(normalized);
          }
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onSpeechPartialResults', (data: { text?: string; listeningSessionId?: string }) => {
          if (!this.isValidListeningEvent(data?.listeningSessionId)) return;
          if (data?.text) {
            this.notifyPartialResult(data.text, data.listeningSessionId);
          }
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onSpeechResults', (data: { text?: string; listeningSessionId?: string }) => {
          if (!this.isValidListeningEvent(data?.listeningSessionId)) return;
          this.setState('IDLE');
          useAudioVisualizerStore.getState().setAudioMetrics(0.05);
          if (data?.text) {
            this.notifyFinalResult(data.text, data.listeningSessionId);
          }
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onSpeechError', (data: { message?: string; code?: number; soft?: boolean; listeningSessionId?: string }) => {
          if (!this.isValidListeningEvent(data?.listeningSessionId)) return;
          useAudioVisualizerStore.getState().setAudioMetrics(0.05);
          const err = data?.message || 'No speech recognized';
          ExpoVoiceService?.stopVoiceCapture?.().catch((e: unknown) => {
            Logger.debug('NativeSpeechEngine', 'stopVoiceCapture on error threw', {
              error: e instanceof Error ? e.message : String(e),
            });
          });

          // Soft events (no speech, timeout, language pack fallback) return cleanly to IDLE with no error flash
          if (
            data?.soft ||
            err.toLowerCase().includes('no speech') ||
            err.toLowerCase().includes('no match') ||
            err.toLowerCase().includes('language') ||
            err.toLowerCase().includes('pack')
          ) {
            this.setState('IDLE');
            this.notifyError(err, data?.listeningSessionId);
            return;
          }

          this.setState('ERROR');
          this.notifyError(err, data?.listeningSessionId);
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onTtsStart', () => {
          this.isSpeaking = true;
          this.callbacks.onAssistantSpeaking?.();
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onTtsDone', () => {
          this.isSpeaking = false;
          this.currentTtsText = '';
          this.notifyTtsProgress();
          if (!this.isQueuedSpeechActive) {
            this.callbacks.onAssistantSpeechEnded?.();
            this.notifyTtsComplete();
          }
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onTtsError', () => {
          this.isSpeaking = false;
          this.currentTtsText = '';
          this.notifyTtsProgress();
          if (!this.isQueuedSpeechActive) {
            this.callbacks.onAssistantSpeechEnded?.();
            this.notifyTtsComplete();
          }
        })
      );

      // Native barge-in trigger event
      this.activeSubscriptions.push(
        emitter.addListener('onBargeInTriggered', () => {
          this.isSpeaking = false;
          this.currentTtsText = '';
          this.notifyTtsComplete();
          this.callbacks.onAssistantSpeechEnded?.();
          this.notifyBargeIn();
        })
      );

      // FIX ISSUE-008 & ISSUE-009: Handle native "ready to listen" signal.
      // VoiceSessionManager emits this after TTS completes in continuous mode.
      // The TS layer restarts recognition so the microphone actually captures audio.
      this.activeSubscriptions.push(
        emitter.addListener('onReadyToListen', () => {
          this.callbacks.onAssistantSpeechEnded?.();
        })
      );

      // FIX ISSUE-008: Log native conversation state changes for observability.
      this.activeSubscriptions.push(
        emitter.addListener('onConversationStateChanged', (data: { currentState?: string }) => {
          if (typeof __DEV__ !== 'undefined' && __DEV__) {
            console.log('[NativeSpeechEngine] Native conversation state:', data?.currentState);
          }
        })
      );
    } catch (e) {
      console.warn('NativeSpeechEngine setupEventListeners error:', e);
    }
  }

  private setState(newState: STTState) {
    this.state = newState;
    this.callbacks.onStateChange?.(newState);
    this.callbackListeners.forEach((cb) => {
      if (cb !== this.callbacks) cb.onStateChange?.(newState);
    });
  }

  private notifyPartialResult(text: string, listeningSessionId?: string) {
    this.callbacks.onPartialResult?.(text, listeningSessionId);
    this.callbackListeners.forEach((cb) => {
      if (cb !== this.callbacks) cb.onPartialResult?.(text, listeningSessionId);
    });
  }

  private notifyFinalResult(text: string, listeningSessionId?: string) {
    this.callbacks.onFinalResult?.(text, listeningSessionId);
    this.callbackListeners.forEach((cb) => {
      if (cb !== this.callbacks) cb.onFinalResult?.(text, listeningSessionId);
    });
  }

  private notifySpeechStarted(listeningSessionId?: string) {
    this.callbacks.onSpeechStarted?.(listeningSessionId);
    this.callbackListeners.forEach((cb) => {
      if (cb !== this.callbacks) cb.onSpeechStarted?.(listeningSessionId);
    });
  }

  private notifySpeechEnded(listeningSessionId?: string) {
    this.callbacks.onSpeechEnded?.(listeningSessionId);
    this.callbackListeners.forEach((cb) => {
      if (cb !== this.callbacks) cb.onSpeechEnded?.(listeningSessionId);
    });
  }

  private notifyError(err: string, listeningSessionId?: string) {
    this.callbacks.onError?.(err, listeningSessionId);
    this.callbackListeners.forEach((cb) => {
      if (cb !== this.callbacks) cb.onError?.(err, listeningSessionId);
    });
  }

  getState(): STTState {
    return this.state;
  }

  private wireSherpaCallbacks(): void {
    try {
      SherpaSpeechEngine.getInstance().setCallbacks({
        onStateChange: (newState) => {
          if (this.activeBackend === 'sherpa') {
            this.setState(newState);
          }
        },
        onSpeechStarted: (listeningSessionId) => {
          if (this.activeBackend === 'sherpa') {
            this.notifySpeechStarted(listeningSessionId);
          }
        },
        onSpeechEnded: (listeningSessionId) => {
          if (this.activeBackend === 'sherpa') {
            this.notifySpeechEnded(listeningSessionId);
          }
        },
        onPartialResult: (text, listeningSessionId) => {
          if (this.activeBackend === 'sherpa') {
            this.notifyPartialResult(text, listeningSessionId);
          }
        },
        onFinalResult: (text, listeningSessionId) => {
          if (this.activeBackend !== 'sherpa') return;
          this.activeBackend = 'none';
          this.activeListeningSessionId = null;
          this.setState('IDLE');
          useAudioVisualizerStore.getState().setAudioMetrics(0.05);
          void ExpoVoiceService?.stopPcmCapture?.().catch(() => undefined);
          void ExpoVoiceService?.stopVoiceCapture?.().catch(() => undefined);
          if (text) {
            this.notifyFinalResult(text, listeningSessionId);
          }
        },
        onError: (errMsg, listeningSessionId) => {
          if (this.activeBackend !== 'sherpa') return;
          this.activeBackend = 'none';
          this.activeListeningSessionId = null;
          this.setState('ERROR');
          useAudioVisualizerStore.getState().setAudioMetrics(0.05);
          void ExpoVoiceService?.stopPcmCapture?.().catch(() => undefined);
          void ExpoVoiceService?.stopVoiceCapture?.().catch(() => undefined);
          this.notifyError(errMsg, listeningSessionId);
        },
      });
    } catch (e) {
      Logger.debug('NativeSpeechEngine', 'Sherpa engine setCallbacks threw', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  registerCallbacks(callbacks: STTCallbacks): () => void {
    this.callbackListeners.add(callbacks);
    this.wireSherpaCallbacks();
    return () => {
      this.callbackListeners.delete(callbacks);
    };
  }

  setCallbacks(callbacks: STTCallbacks) {
    this.callbacks = { ...this.callbacks, ...callbacks };
    this.callbackListeners.add(callbacks);
    this.wireSherpaCallbacks();
  }

  onTtsComplete(listener: () => void): () => void {
    this.ttsCompletionListeners.add(listener);
    return () => this.ttsCompletionListeners.delete(listener);
  }

  onTtsProgress(listener: () => void): () => void {
    this.ttsProgressListeners.add(listener);
    return () => this.ttsProgressListeners.delete(listener);
  }

  onBargeIn(listener: () => void): () => void {
    this.bargeInListeners.add(listener);
    return () => this.bargeInListeners.delete(listener);
  }

  private notifyBargeIn() {
    this.bargeInListeners.forEach((listener) => {
      try {
        listener();
      } catch (e) {
        console.warn('[NativeSpeechEngine] Barge-in listener threw:', e);
      }
    });
  }

  beginQueuedSpeech(): void {
    this.isQueuedSpeechActive = true;
  }

  finishQueuedSpeech(): void {
    if (!this.isQueuedSpeechActive) return;
    this.isQueuedSpeechActive = false;
    this.callbacks.onAssistantSpeechEnded?.();
    this.notifyTtsComplete();
  }

  cancelQueuedSpeech(): void {
    this.isQueuedSpeechActive = false;
    this.notifyTtsProgress();
    this.notifyTtsComplete();
  }

  private notifyTtsProgress() {
    const listeners = [...this.ttsProgressListeners];
    this.ttsProgressListeners.clear();
    listeners.forEach((listener) => listener());
  }

  private notifyTtsComplete() {
    const listeners = [...this.ttsCompletionListeners];
    this.ttsCompletionListeners.clear();
    listeners.forEach((listener) => listener());
  }

  async checkAndRequestMicrophonePermission(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;
    if (!PermissionsAndroid) return true;
    try {
      const hasPermission = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
      );
      if (hasPermission) return true;

      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        {
          title: 'Microphone Permission Needed',
          message:
            'Voice input needs microphone access. Android uses the speech recognition service selected on this device; its data handling depends on that service.',
          buttonPositive: 'Allow Microphone',
          buttonNegative: 'Deny',
        }
      );
      return result === PermissionsAndroid.RESULTS.GRANTED;
    } catch (e) {
      console.warn('Microphone permission check error:', e);
      return false;
    }
  }

  async startListening(language?: string, listeningSessionId?: string): Promise<boolean> {
    const hasPermission = await this.checkAndRequestMicrophonePermission();
    if (!hasPermission) {
      this.activeListeningSessionId = null;
      this.setState('ERROR');
      if (this.callbacks.onError) {
        this.callbacks.onError(
          'Microphone permission denied. Enable microphone in Android App Settings.',
          listeningSessionId
        );
      }
      return false;
    }

    this.activeListeningSessionId = listeningSessionId ?? null;
    const recognitionLanguage =
      language || useSettingsStore.getState().config.speechRecognitionLanguage || undefined;
    const enginePreference = useSpeechPreferencesStore.getState().preferences.enginePreference;

    // Primary Silent Microphone Architecture: AudioRecord PCM capture + Sherpa-ONNX STT
    // Zero Android RecognitionService earcons and zero global audio muting.
    if (
      enginePreference !== 'android' &&
      ExpoVoiceService &&
      typeof ExpoVoiceService.startPcmCapture === 'function'
    ) {
      const sherpa = SherpaSpeechEngine.getInstance();
      const sherpaReady = (await sherpa.isAvailable()) || (await sherpa.ensureInitialized(recognitionLanguage));
      if (sherpaReady) {
        this.wireSherpaCallbacks();
        this.activeBackend = 'sherpa';
        this.setState('STARTING');
        try {
          const captureStarted = await ExpoVoiceService.startVoiceCapture?.();
          if (captureStarted === false) {
            throw new Error('Android could not start the microphone foreground service.');
          }
          const sherpaOk = await sherpa.startListening(listeningSessionId);
          if (!sherpaOk) {
            throw new Error('Sherpa-ONNX failed to start recognition stream.');
          }
          const pcmStarted = await ExpoVoiceService.startPcmCapture(listeningSessionId);
          if (pcmStarted === false) {
            await sherpa.stopListening(false).catch(() => undefined);
            throw new Error('AudioRecord failed to start PCM capture.');
          }
          return true;
        } catch (err: unknown) {
          this.activeBackend = 'none';
          await sherpa.stopListening(false).catch(() => undefined);
          await ExpoVoiceService.stopPcmCapture?.().catch(() => undefined);
          await ExpoVoiceService.stopVoiceCapture?.().catch(() => undefined);
          Logger.warn('NativeSpeechEngine', 'Silent Sherpa+AudioRecord pipeline failed, falling back if allowed', {
            error: err instanceof Error ? err.message : String(err),
          });
          if (enginePreference === 'sherpa-onnx') {
            this.activeListeningSessionId = null;
            this.setState('ERROR');
            this.callbacks.onError?.(
              err instanceof Error ? err.message : 'Failed to start silent speech recognition.',
              listeningSessionId
            );
            return false;
          }
        }
      }
    }

    if (!ExpoVoiceService || typeof ExpoVoiceService.startSpeechRecognition !== 'function') {
      this.activeListeningSessionId = null;
      this.activeBackend = 'none';
      this.setState('ERROR');
      if (this.callbacks.onError) {
        this.callbacks.onError('Native voice service is not available on this client.', listeningSessionId);
      }
      return false;
    }

    // Fallback: Android SpeechRecognizer (platform RecognitionService may emit OS earcons)
    this.activeBackend = 'android';
    this.setState('STARTING');
    try {
      const feedback = AudioFeedbackManager.getInstance();
      await feedback.prepareMicStart();
      const captureStarted = await ExpoVoiceService.startVoiceCapture?.();
      if (captureStarted === false) {
        throw new Error('Android could not start the microphone foreground service.');
      }
      await feedback.nativeEarcons.enqueue(async () => {
        await ExpoVoiceService!.startSpeechRecognition!(recognitionLanguage, listeningSessionId);
      });
      return true;
    } catch (e: unknown) {
      this.activeBackend = 'none';
      this.activeListeningSessionId = null;
      this.setState('ERROR');
      ExpoVoiceService.stopVoiceCapture?.().catch((err: unknown) => {
        Logger.debug('NativeSpeechEngine', 'stopVoiceCapture error on failure', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
      if (this.callbacks.onError) {
        this.callbacks.onError(
          e instanceof Error ? e.message : 'Failed to start speech recognition.',
          listeningSessionId
        );
      }
      return false;
    }
  }

  async stopListening(): Promise<MicShutdownOutcome> {
    const backend = this.activeBackend;
    this.activeBackend = 'none';
    this.activeListeningSessionId = null;

    if (backend === 'sherpa') {
      await SherpaSpeechEngine.getInstance().stopListening(false).catch((err: unknown) => {
        Logger.debug('NativeSpeechEngine', 'Sherpa stopListening threw', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
      this.state = 'IDLE';
      useAudioVisualizerStore.getState().setAudioMetrics(0.05);
      if (!ExpoVoiceService) return 'LIFECYCLE_TERMINATED';
      try {
        await ExpoVoiceService.stopPcmCapture?.();
        await ExpoVoiceService.stopVoiceCapture?.();
        return 'LIFECYCLE_TERMINATED';
      } catch (e: unknown) {
        Logger.debug('NativeSpeechEngine', 'stopPcmCapture threw', {
          error: e instanceof Error ? e.message : String(e),
        });
        return 'FAILED';
      }
    }

    await SherpaSpeechEngine.getInstance().stopListening(false).catch((err: unknown) => {
      Logger.debug('NativeSpeechEngine', 'Sherpa stopListening threw', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
    if (this.state === 'IDLE') {
      return 'LIFECYCLE_TERMINATED';
    }
    this.state = 'IDLE';
    useAudioVisualizerStore.getState().setAudioMetrics(0.05);

    if (!ExpoVoiceService) return 'LIFECYCLE_TERMINATED';
    try {
      const feedback = AudioFeedbackManager.getInstance();
      await feedback.notifyMicStop();
      const voiceServiceObj = ExpoVoiceService as {
        cancelSpeechRecognition?: () => Promise<string | boolean | void>;
        stopSpeechRecognition?: () => Promise<string | boolean | void>;
      };
      let nativeOutcome: unknown = 'CANCEL_REQUESTED';
      await feedback.nativeEarcons.enqueue(async () => {
        if (typeof voiceServiceObj.cancelSpeechRecognition === 'function') {
          nativeOutcome = await voiceServiceObj.cancelSpeechRecognition();
        } else if (typeof voiceServiceObj.stopSpeechRecognition === 'function') {
          nativeOutcome = await voiceServiceObj.stopSpeechRecognition();
        }
      });
      await ExpoVoiceService.stopVoiceCapture?.();
      if (
        nativeOutcome === 'LIFECYCLE_TERMINATED' ||
        nativeOutcome === 'CANCEL_REQUESTED' ||
        nativeOutcome === 'TIMEOUT' ||
        nativeOutcome === 'FAILED'
      ) {
        return nativeOutcome;
      }
      return nativeOutcome === false ? 'FAILED' : 'CANCEL_REQUESTED';
    } catch (e: unknown) {
      Logger.debug('NativeSpeechEngine', 'stopListening threw', {
        error: e instanceof Error ? e.message : String(e),
      });
      return 'FAILED';
    }
  }

  isSTTAvailable(): boolean {
    if (!ExpoVoiceService || typeof ExpoVoiceService.isSTTAvailable !== 'function') return false;
    return ExpoVoiceService.isSTTAvailable();
  }

  // Text To Speech API
  async speak(text: string, rate = 1.0, pitch = 1.0, queueMode?: number): Promise<boolean> {
    if (!ExpoVoiceService || typeof ExpoVoiceService.speak !== 'function') return false;
    // Strip markdown formatting for natural speech
    const cleanSpeech = text
      .replace(/[*_#`~[\]]/g, '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/\{.*\}/g, '')
      .trim();

    if (!cleanSpeech) return false;

    try {
      this.currentTtsText = cleanSpeech;
      return await ExpoVoiceService.speak(cleanSpeech, rate, pitch, queueMode);
    } catch (e) {
      console.warn('Native TTS speak error:', e);
      return false;
    }
  }

  isLikelyTtsEcho(transcript: string, assistantText = ''): boolean {
    const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const candidate = normalize(transcript);
    if (!candidate) return true;

    // Never treat as echo if TTS is not currently playing audio through speaker
    if (!this.isCurrentlySpeaking()) {
      return false;
    }

    // Interruption keywords should NEVER be suppressed as echo
    const interruptionWords = [
      'stop', 'cancel', 'pause', 'quiet', 'shut up', 'silence', 'wait',
      'enough', 'halt', 'nevermind', 'never mind', 'hey agent', 'next',
      'no', 'exit', 'close'
    ];
    if (interruptionWords.some((w) => candidate === w || candidate.startsWith(w + ' '))) {
      return false;
    }

    // Questions and commands should NEVER be suppressed as echo
    const queryStarters = [
      'what', 'why', 'how', 'who', 'when', 'where', 'which', 'can', 'could',
      'would', 'will', 'is', 'are', 'do', 'does', 'did', 'tell', 'show',
      'open', 'check', 'please', 'help', 'search', 'play', 'call'
    ];
    if (queryStarters.some((w) => candidate === w || candidate.startsWith(w + ' '))) {
      return false;
    }

    const current = normalize(this.currentTtsText);
    const response = normalize(assistantText);
    return Boolean(
      (current && (current.includes(candidate) || candidate.includes(current.slice(0, Math.min(current.length, candidate.length))))) ||
      (response && response.includes(candidate))
    );
  }

  async stopSpeaking(): Promise<boolean> {
    this.isSpeaking = false;
    this.currentTtsText = '';
    this.isQueuedSpeechActive = false;
    this.notifyTtsProgress();
    this.notifyTtsComplete();
    this.callbacks.onAssistantSpeechEnded?.();

    if (!ExpoVoiceService || typeof ExpoVoiceService.stopSpeaking !== 'function') return false;
    try {
      return await ExpoVoiceService.stopSpeaking();
    } catch (e: unknown) {
      Logger.debug('NativeSpeechEngine', 'stopSpeaking threw', {
        error: e instanceof Error ? e.message : String(e),
      });
      return false;
    }
  }

  isCurrentlySpeaking(): boolean {
    if (this.isSpeaking) return true;
    if (!ExpoVoiceService || typeof ExpoVoiceService.isSpeaking !== 'function') return this.isSpeaking;
    try {
      return ExpoVoiceService.isSpeaking();
    } catch (e) {
      Logger.debug('NativeSpeechEngine', 'isSpeaking check threw', {
        error: e instanceof Error ? e.message : String(e),
      });
      return this.isSpeaking;
    }
  }
}
