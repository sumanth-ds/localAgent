import { PermissionsAndroid, Platform } from 'react-native';
import ExpoVoiceService, { eventEmitter } from '../../../modules/expo-voice-service/src';

/** A single, explicitly armed wake phrase recognition session. It never rearms itself. */
export class WakeWordEngine {
  private active = false;
  private subscriptions: { remove: () => void }[] = [];
  private phrase = 'hey agent';

  constructor(private onWake: () => void, private onEnded: () => void = () => {}) {}

  async startListening(): Promise<boolean> {
    if (this.active) return true;
    if (!ExpoVoiceService || !eventEmitter) return false;
    if (Platform.OS === 'android' && !(await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO))) {
      const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      if (result !== PermissionsAndroid.RESULTS.GRANTED) return false;
    }
    this.active = true;
    const emitter = eventEmitter as any;
    this.subscriptions = [
      emitter.addListener('onSpeechPartialResults', ({ text }: { text?: string }) => this.checkPhrase(text)),
      emitter.addListener('onSpeechResults', ({ text }: { text?: string }) => {
        if (this.checkPhrase(text)) return;
        this.finish();
      }),
      emitter.addListener('onSpeechError', () => this.finish()),
    ];
    try {
      await ExpoVoiceService.startWakeWordDetection();
      // SpeechRecognizer needs an active microphone foreground service on Android.
      await ExpoVoiceService.startVoiceCapture?.();
      await ExpoVoiceService.startSpeechRecognition();
      return true;
    } catch {
      this.finish();
      return false;
    }
  }

  private checkPhrase(text?: string): boolean {
    if (!this.active || !text?.toLowerCase().includes(this.phrase)) return false;
    this.active = false;
    this.removeSubscriptions();
    ExpoVoiceService?.cancelSpeechRecognition?.().catch(() => {});
    ExpoVoiceService?.stopVoiceCapture?.().catch(() => {});
    ExpoVoiceService?.stopWakeWordDetection().catch(() => {});
    this.onWake();
    return true;
  }

  private finish() {
    if (!this.active) return;
    this.active = false;
    this.removeSubscriptions();
    ExpoVoiceService?.cancelSpeechRecognition?.().catch(() => {});
    ExpoVoiceService?.stopVoiceCapture?.().catch(() => {});
    ExpoVoiceService?.stopWakeWordDetection().catch(() => {});
    this.onEnded();
  }

  private removeSubscriptions() {
    this.subscriptions.forEach((subscription) => subscription.remove());
    this.subscriptions = [];
  }

  isActive() { return this.active; }

  async stopListening() {
    const wasActive = this.active;
    this.active = false;
    this.removeSubscriptions();
    try { await ExpoVoiceService?.cancelSpeechRecognition?.(); } catch {}
    try { await ExpoVoiceService?.stopWakeWordDetection(); } catch {}
    try { await ExpoVoiceService?.stopVoiceCapture?.(); } catch {}
    if (wasActive) this.onEnded();
  }
}
