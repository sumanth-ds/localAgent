import { PermissionsAndroid, Platform } from 'react-native';
import ExpoVoiceService, { eventEmitter } from '../../../modules/expo-voice-service/src';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';

export type STTState = 'IDLE' | 'STARTING' | 'LISTENING' | 'RECORDING' | 'PROCESSING' | 'ERROR';

export interface STTCallbacks {
  onStateChange?: (state: STTState) => void;
  onPartialResult?: (partialText: string) => void;
  onFinalResult?: (finalText: string) => void;
  onError?: (error: string) => void;
}

export class NativeSpeechEngine {
  private static instance: NativeSpeechEngine | null = null;
  private state: STTState = 'IDLE';
  private callbacks: STTCallbacks = {};
  private activeSubscriptions: { remove: () => void }[] = [];
  private isSpeaking = false;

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
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onSpeechError', (data: { message?: string; code?: number; soft?: boolean }) => {
          useAudioVisualizerStore.getState().setAudioMetrics(0.05);
          const err = data?.message || 'No speech recognized';

          // Soft events (no speech, timeout, language pack fallback) return cleanly to IDLE with no error flash
          if (
            data?.soft ||
            err.toLowerCase().includes('no speech') ||
            err.toLowerCase().includes('no match') ||
            err.toLowerCase().includes('language') ||
            err.toLowerCase().includes('pack')
          ) {
            this.setState('IDLE');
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
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onTtsDone', () => {
          this.isSpeaking = false;
        })
      );

      this.activeSubscriptions.push(
        emitter.addListener('onTtsError', () => {
          this.isSpeaking = false;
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
    this.callbacks = callbacks;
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
            'The private voice assistant requires microphone access to transcribe speech locally without sending data to the cloud.',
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

    if (!ExpoVoiceService || typeof ExpoVoiceService.startSpeechRecognition !== 'function') {
      this.setState('ERROR');
      if (this.callbacks.onError) {
        this.callbacks.onError('Native voice service is not available on this client.');
      }
      return false;
    }

    this.setState('STARTING');
    try {
      await ExpoVoiceService.startSpeechRecognition(language);
      return true;
    } catch (e: any) {
      this.setState('ERROR');
      if (this.callbacks.onError) {
        this.callbacks.onError(e.message || 'Failed to start speech recognition.');
      }
      return false;
    }
  }

  async stopListening(): Promise<boolean> {
    if (this.state === 'IDLE') {
      return true;
    }
    this.callbacks = {}; // Invalidate callbacks immediately to discard any trailing binder events
    this.state = 'IDLE';
    useAudioVisualizerStore.getState().setAudioMetrics(0.05);

    if (!ExpoVoiceService) return false;
    try {
      if (typeof (ExpoVoiceService as any).cancelSpeechRecognition === 'function') {
        await (ExpoVoiceService as any).cancelSpeechRecognition();
      } else if (typeof ExpoVoiceService.stopSpeechRecognition === 'function') {
        await ExpoVoiceService.stopSpeechRecognition();
      }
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
      return await ExpoVoiceService.speak(cleanSpeech, rate, pitch);
    } catch (e) {
      console.warn('Native TTS speak error:', e);
      return false;
    }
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
    if (!ExpoVoiceService || typeof ExpoVoiceService.isSpeaking !== 'function') return false;
    return ExpoVoiceService.isSpeaking();
  }
}
