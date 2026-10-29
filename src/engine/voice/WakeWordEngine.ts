import { Platform, PermissionsAndroid } from 'react-native';
import ExpoVoiceService, { eventEmitter } from '../../../modules/expo-voice-service/src';

export class WakeWordEngine {
  private isListening = false;
  private sensitivity = 0.65;
  private onWakeCallback: (() => void) | null = null;
  private permissionGranted = false;
  private subscriptions: { remove: () => void }[] = [];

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

  private checkSpeechForWakeWord(text?: string): void {
    if (!text || !this.isListening) return;
    const clean = text.toLowerCase().trim();
    if (
      clean.includes('hey agent') ||
      clean.includes('hello agent') ||
      clean.includes('ok agent') ||
      clean.includes('hey assistant') ||
      clean === 'agent' ||
      clean.startsWith('agent ')
    ) {
      console.log('[WakeWordEngine] Wake word spotted in speech stream:', text);
      this.triggerWake();
    }
  }

  async startListening(): Promise<boolean> {
    if (this.isListening) return true;

    const permitted = await this.checkAndRequestPermission();
    this.isListening = true;

    if (permitted && ExpoVoiceService) {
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
        }
      } catch (e) {
        console.warn('Wake-word event setup error:', e);
      }
    }

    console.log(`[WakeWordEngine] Continuous keyword spotter armed locally (sensitivity: ${this.sensitivity}).`);
    return true;
  }

  triggerWake(): void {
    if (this.onWakeCallback) {
      console.log('[WakeWordEngine] Keyword "Hey Agent" detected!');
      this.onWakeCallback();
    }
  }

  async stopListening(): Promise<void> {
    this.isListening = false;
    this.subscriptions.forEach((sub) => {
      try {
        sub.remove();
      } catch (_) {}
    });
    this.subscriptions = [];

    if (ExpoVoiceService && typeof ExpoVoiceService.stopWakeWordDetection === 'function' && this.permissionGranted) {
      try {
        await ExpoVoiceService.stopWakeWordDetection();
      } catch (_) {}
    }
  }

  isActive(): boolean {
    return this.isListening;
  }

  hasPermission(): boolean {
    return this.permissionGranted;
  }
}
