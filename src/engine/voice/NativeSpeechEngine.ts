let PermissionsAndroid: any = null;
let Platform: any = { OS: 'android' };
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const RN = require('react-native');
  PermissionsAndroid = RN.PermissionsAndroid;
  Platform = RN.Platform;
} catch {
  // Safe Node testing fallback
}
import ExpoVoiceService, { eventEmitter } from '../../../modules/expo-voice-service/src';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import { useSettingsStore } from '../../state/useSettingsStore';
import { SherpaSpeechEngine } from './SherpaSpeechEngine';

export type STTState = 'IDLE' | 'STARTING' | 'LISTENING' | 'RECORDING' | 'PROCESSING' | 'ERROR';

export interface STTCallbacks {
  onStateChange?: (state: STTState) => void;
  onPartialResult?: (partialText: string) => void;
  onFinalResult?: (finalText: string) => void;
  onError?: (error: string) => void;
  onSpeechStarted?: () => void;
  onSpeechEnded?: () => void;
  onAssistantSpeaking?: () => void;
  onAssistantSpeechEnded?: () => void;
}

export class NativeSpeechEngine {
  private static instance: NativeSpeechEngine | null = null;
  private state: STTState = 'IDLE';
  private callbacks: STTCallbacks = {};
  private activeSubscriptions: { remove: () => void }[] = [];
  private isSpeaking = false;
  private currentTtsText = '';
  private ttsCompletionListeners = new Set<() => void>();
  private ttsProgressListeners = new Set<() => void>();
  private isQueuedSpeechActive = false;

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
    if (!eventEmitter || typeof (eventEmitter as any).addListener !== 'function') return;

    const emitter = eventEmitter as any;

    try {
      this.activeSubscriptions.push(
        emitter.addListener('onSpeechReady', () => {
          // Only transition if a session was actively requested (prevents ghost wake-ups on navigation)
          if (this.state === 'STARTING') {
            this.setState('LISTENING');
          }
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onSpeechStart', () => {
          if (this.state === 'STARTING' || this.state === 'LISTENING') {
            this.setState('RECORDING');
            this.callbacks.onSpeechStarted?.();
          }
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onSpeechEndpoint', () => {
          if (this.state !== 'IDLE') {
            this.setState('PROCESSING');
            this.callbacks.onSpeechEnded?.();
          }
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onSpeechRms', (data: { rms?: number }) => {
          if (this.state !== 'IDLE' && data && typeof data.rms === 'number') {
            // Normalize RMS dB (-2 to 10 typical Android range) to 0.0 - 1.0 for visualizer
            const normalized = Math.max(0.1, Math.min(1.0, (data.rms + 2) / 10));
            useAudioVisualizerStore.getState().setAudioMetrics(normalized);
          }
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onSpeechPartialResults', (data: { text?: string }) => {
          if (this.state !== 'IDLE' && data?.text && this.callbacks.onPartialResult) {
            this.callbacks.onPartialResult(data.text);
          }
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onSpeechResults', (data: { text?: string }) => {
          if (this.state === 'IDLE') return;
          this.setState('IDLE');
          useAudioVisualizerStore.getState().setAudioMetrics(0.05);
          if (data?.text && this.callbacks.onFinalResult) {
            this.callbacks.onFinalResult(data.text);
          }
          ExpoVoiceService?.stopVoiceCapture?.().catch(() => {});
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onSpeechError', (data: { message?: string; code?: number; soft?: boolean }) => {
          useAudioVisualizerStore.getState().setAudioMetrics(0.05);
          const err = data?.message || 'No speech recognized';
          ExpoVoiceService?.stopVoiceCapture?.().catch(() => {});

          // Soft events (no speech, timeout, language pack fallback) return cleanly to IDLE with no error flash
          if (
            data?.soft ||
            err.toLowerCase().includes('no speech') ||
            err.toLowerCase().includes('no match') ||
            err.toLowerCase().includes('language') ||
            err.toLowerCase().includes('pack')
          ) {
            this.setState('IDLE');
            if (this.callbacks.onError) {
              this.callbacks.onError(err);
            }
            return;
          }

          this.setState('ERROR');
          if (this.callbacks.onError) {
            this.callbacks.onError(err);
          }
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
    } catch (e) {
      console.warn('NativeSpeechEngine setupEventListeners error:', e);
    }
  }

  private setState(newState: STTState) {
    this.state = newState;
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange(newState);
    }
  }

  getState(): STTState {
    return this.state;
  }

  setCallbacks(callbacks: STTCallbacks) {
    this.callbacks = { ...this.callbacks, ...callbacks };
    SherpaSpeechEngine.getInstance().setCallbacks(callbacks);
  }

  onTtsComplete(listener: () => void): () => void {
    this.ttsCompletionListeners.add(listener);
    return () => this.ttsCompletionListeners.delete(listener);
  }

  onTtsProgress(listener: () => void): () => void {
    this.ttsProgressListeners.add(listener);
    return () => this.ttsProgressListeners.delete(listener);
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

  async startListening(language?: string): Promise<boolean> {
    const hasPermission = await this.checkAndRequestMicrophonePermission();
    if (!hasPermission) {
      this.setState('ERROR');
      if (this.callbacks.onError) {
        this.callbacks.onError('Microphone permission denied. Enable microphone in Android App Settings.');
      }
      return false;
    }

    const sherpa = SherpaSpeechEngine.getInstance();
    if (await sherpa.isAvailable()) {
      const sherpaOk = await sherpa.startListening();
      if (sherpaOk) {
        this.setState('LISTENING');
        return true;
      }
    }

    if (!ExpoVoiceService || typeof ExpoVoiceService.startSpeechRecognition !== 'function') {
      this.setState('ERROR');
      if (this.callbacks.onError) {
        this.callbacks.onError('Native voice service is not available on this client.');
      }
      return false;
    }

    this.setState('STARTING');
    try {
      const captureStarted = await ExpoVoiceService.startVoiceCapture?.();
      if (captureStarted === false) {
        throw new Error('Android could not start the microphone foreground service.');
      }
      const recognitionLanguage =
        language || useSettingsStore.getState().config.speechRecognitionLanguage || undefined;
      await ExpoVoiceService.startSpeechRecognition(recognitionLanguage);
      return true;
    } catch (e: any) {
      this.setState('ERROR');
      ExpoVoiceService.stopVoiceCapture?.().catch(() => {});
      if (this.callbacks.onError) {
        this.callbacks.onError(e.message || 'Failed to start speech recognition.');
      }
      return false;
    }
  }

  async stopListening(): Promise<boolean> {
    await SherpaSpeechEngine.getInstance().stopListening().catch(() => {});
    if (this.state === 'IDLE') {
      return true;
    }
    this.state = 'IDLE';
    useAudioVisualizerStore.getState().setAudioMetrics(0.05);

    if (!ExpoVoiceService) return false;
    try {
      if (typeof (ExpoVoiceService as any).cancelSpeechRecognition === 'function') {
        await (ExpoVoiceService as any).cancelSpeechRecognition();
      } else if (typeof ExpoVoiceService.stopSpeechRecognition === 'function') {
        await ExpoVoiceService.stopSpeechRecognition();
      }
      await ExpoVoiceService.stopVoiceCapture?.();
      return true;
    } catch (_: any) {
      return false;
    }
  }

  isSTTAvailable(): boolean {
    if (!ExpoVoiceService || typeof ExpoVoiceService.isSTTAvailable !== 'function') return false;
    return ExpoVoiceService.isSTTAvailable();
  }

  // Text To Speech API
  async speak(text: string, rate = 1.0, pitch = 1.0): Promise<boolean> {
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
      return await ExpoVoiceService.speak(cleanSpeech, rate, pitch);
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
    if (!ExpoVoiceService || typeof ExpoVoiceService.stopSpeaking !== 'function') return false;
    try {
      return await ExpoVoiceService.stopSpeaking();
    } catch (_: any) {
      return false;
    }
  }

  isCurrentlySpeaking(): boolean {
    if (this.isSpeaking) return true;
    if (!ExpoVoiceService || typeof ExpoVoiceService.isSpeaking !== 'function') return this.isSpeaking;
    try {
      return ExpoVoiceService.isSpeaking();
    } catch {
      return this.isSpeaking;
    }
  }
}
