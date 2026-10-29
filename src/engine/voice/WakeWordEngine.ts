import { Platform, PermissionsAndroid } from 'react-native';
import ExpoVoiceService, { eventEmitter } from '../../../modules/expo-voice-service/src';

export class WakeWordEngine {
  private isListening = false;
  private isPaused = false;
  private sensitivity = 0.65;
  private onWakeCallback: (() => void) | null = null;
  private permissionGranted = false;
  private subscriptions: { remove: () => void }[] = [];
  private restartTimer: any = null;

  constructor(onWake: () => void) {
    this.onWakeCallback = onWake;
  }

  setSensitivity(val: number): void {
    this.sensitivity = Math.max(0.1, Math.min(1.0, val));
  }

  async checkAndRequestPermission(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;

    try {
      const hasPermission = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
      );
      if (hasPermission) {
        this.permissionGranted = true;
        return true;
      }

      const status = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        {
          title: 'Microphone Permission Required',
          message:
            'The Local Private Voice Assistant needs microphone access to detect "Hey Agent" and transcribe your voice locally on this device.',
          buttonPositive: 'Grant Permission',
          buttonNegative: 'Cancel',
        }
      );

      this.permissionGranted = status === PermissionsAndroid.RESULTS.GRANTED;
      return this.permissionGranted;
    } catch (e) {
      console.warn('Microphone permission request error:', e);
      return false;
    }
  }

  private checkSpeechForWakeWord(text?: string): boolean {
    if (!text || !this.isListening || this.isPaused) return false;
    const clean = text.toLowerCase().trim();

    const wakeTriggers = [
      'hey agent',
      'hello agent',
      'hi agent',
      'ok agent',
      'okay agent',
      'hey assistant',
      'wake up',
    ];

    const matched =
      wakeTriggers.some((t) => clean.includes(t)) ||
      clean === 'agent' ||
      clean.startsWith('agent ') ||
      clean.endsWith(' agent');

    if (matched) {
      console.log('[WakeWordEngine] Keyword "Hey Agent" spotted in stream:', text);
      this.pause();
      this.triggerWake();
      return true;
    }
    return false;
  }

  private scheduleSpottingRestart(delayMs = 350): void {
    if (!this.isListening || this.isPaused) return;

    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }

    this.restartTimer = setTimeout(async () => {
      this.restartTimer = null;
      if (this.isListening && !this.isPaused && ExpoVoiceService) {
        try {
          await ExpoVoiceService.startSpeechRecognition();
        } catch (e) {
          // If already starting or recognizer busy, retry once shortly
          if (this.isListening && !this.isPaused) {
            this.scheduleSpottingRestart(600);
          }
        }
      }
    }, delayMs);
  }

  async startListening(): Promise<boolean> {
    if (this.isListening && !this.isPaused) return true;

    const permitted = await this.checkAndRequestPermission();
    if (!permitted) return false;

    this.isListening = true;
    this.isPaused = false;

    // Clean any prior subscriptions before registering
    this.subscriptions.forEach((sub) => {
      try {
        sub.remove();
      } catch (_) {}
    });
    this.subscriptions = [];

    if (ExpoVoiceService) {
      try {
        if (typeof ExpoVoiceService.startWakeWordDetection === 'function') {
          await ExpoVoiceService.startWakeWordDetection();
        }

        if (eventEmitter && typeof (eventEmitter as any).addListener === 'function') {
          const emitter = eventEmitter as any;

          this.subscriptions.push(
            emitter.addListener('onSpeechPartialResults', (data: { text?: string }) => {
              this.checkSpeechForWakeWord(data?.text);
            })
          );

          this.subscriptions.push(
            emitter.addListener('onSpeechResults', (data: { text?: string }) => {
              this.checkSpeechForWakeWord(data?.text);
            })
          );

          // Handle recognition timeout / silence — seamless continuous loop
          this.subscriptions.push(
            emitter.addListener('onSpeechEndpoint', () => {
              if (this.isListening && !this.isPaused) {
                this.scheduleSpottingRestart(300);
              }
            })
          );

          this.subscriptions.push(
            emitter.addListener('onSpeechError', (data: { soft?: boolean }) => {
              if (this.isListening && !this.isPaused) {
                // If soft timeout / no-match, silently restart listening
                this.scheduleSpottingRestart(350);
              }
            })
          );
        }

        // Begin active recognition for keyword spotting
        await ExpoVoiceService.startSpeechRecognition();
      } catch (e) {
        console.warn('Wake-word spotting session start error:', e);
      }
    }

    console.log(`[WakeWordEngine] Continuous keyword spotter armed locally (sensitivity: ${this.sensitivity}).`);
    return true;
  }

  pause(): void {
    this.isPaused = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (ExpoVoiceService && typeof ExpoVoiceService.stopSpeechRecognition === 'function') {
      try {
        ExpoVoiceService.stopSpeechRecognition();
      } catch (_) {}
    }
  }

  resume(): void {
    if (!this.isListening) return;
    this.isPaused = false;
    this.scheduleSpottingRestart(250);
  }

  triggerWake(): void {
    if (this.onWakeCallback) {
      this.onWakeCallback();
    }
  }

  async stopListening(): Promise<void> {
    this.isListening = false;
    this.isPaused = true;

    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }

    this.subscriptions.forEach((sub) => {
      try {
        sub.remove();
      } catch (_) {}
    });
    this.subscriptions = [];

    if (ExpoVoiceService) {
      try {
        if (typeof ExpoVoiceService.stopSpeechRecognition === 'function') {
          await ExpoVoiceService.stopSpeechRecognition();
        }
      } catch (_) {}

      try {
        if (typeof ExpoVoiceService.stopWakeWordDetection === 'function' && this.permissionGranted) {
          await ExpoVoiceService.stopWakeWordDetection();
        }
      } catch (_) {}
    }
  }

  isActive(): boolean {
    return this.isListening && !this.isPaused;
  }

  hasPermission(): boolean {
    return this.permissionGranted;
  }
}
