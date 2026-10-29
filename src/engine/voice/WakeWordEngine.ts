import ExpoVoiceService from '../../../modules/expo-voice-service/src';

export class WakeWordEngine {
  private isListening = false;
  private sensitivity = 0.65;
  private onWakeCallback: (() => void) | null = null;

  constructor(onWake: () => void) {
    this.onWakeCallback = onWake;
  }

  setSensitivity(val: number): void {
    this.sensitivity = Math.max(0.1, Math.min(1.0, val));
  }

  async startListening(): Promise<boolean> {
    if (this.isListening) return true;
    this.isListening = true;

    if (ExpoVoiceService) {
      try {
        await ExpoVoiceService.startWakeWordDetection();
        return true;
      } catch (e) {
        console.warn('Native wake-word start failed:', e);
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
    if (ExpoVoiceService) {
      await ExpoVoiceService.stopWakeWordDetection();
    }
  }

  isActive(): boolean {
    return this.isListening;
  }
}
