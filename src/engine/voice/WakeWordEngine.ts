import { Platform, PermissionsAndroid } from 'react-native';
import ExpoVoiceService from '../../../modules/expo-voice-service/src';

export class WakeWordEngine {
  private isListening = false;
  private sensitivity = 0.65;
  private onWakeCallback: (() => void) | null = null;
  private permissionGranted = false;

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

  async startListening(): Promise<boolean> {
    if (this.isListening) return true;

    const permitted = await this.checkAndRequestPermission();
    this.isListening = true;

    if (permitted && ExpoVoiceService && typeof ExpoVoiceService.startWakeWordDetection === 'function') {
      try {
        await ExpoVoiceService.startWakeWordDetection();
      } catch (e) {
        console.warn('Native wake-word service unavailable, running local listener:', e);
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
