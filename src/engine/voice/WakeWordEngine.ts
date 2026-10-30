import { PermissionsAndroid, Platform } from 'react-native';
import ExpoVoiceService, { eventEmitter } from '../../../modules/expo-voice-service/src';

/** Foreground-only phrase gate. This is not a low-power keyword detector and never rearms itself. */
export class WakeWordEngine {
  private active = false;
  private subscriptions: { remove: () => void }[] = [];
  private phrase = 'hey agent';

  constructor(
    private onWake: () => void,
    private onEnded: () => void = () => {},
    private onError: (message: string) => void = () => {},
  ) {}

  async startListening(): Promise<boolean> {
    if (this.active) return true;
    if (!ExpoVoiceService || !eventEmitter) {
      this.onError('Voice service is unavailable in this app build.');
      return false;
    }
    if (Platform.OS === 'android' && !(await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO))) {
      const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      if (result !== PermissionsAndroid.RESULTS.GRANTED) {
        this.onError('Allow microphone access to use the in-app wake phrase.');
        return false;
      }
    }
    this.active = true;
    const emitter = eventEmitter as any;
    this.subscriptions = [
      emitter.addListener('onSpeechPartialResults', ({ text }: { text?: string }) => this.checkPhrase(text)),
      emitter.addListener('onSpeechResults', ({ text }: { text?: string }) => {
        if (this.checkPhrase(text)) return;
        this.finish('I did not hear “Hey Agent”. Arm the one-time listener and try again.');
      }),
      emitter.addListener('onSpeechError', ({ message }: { message?: string }) => this.finish(message || 'The wake phrase session ended. Arm it again to retry.')),
    ];
    try {
      if (!ExpoVoiceService.isSTTAvailable()) {
        this.finish('On-device speech recognition is unavailable. Install an offline speech model in Android voice settings.');
        return false;
      }
      await ExpoVoiceService.startSpeechRecognition('en-US');
      return true;
    } catch {
      this.finish('Could not start on-device speech recognition. Check microphone permission and try again.');
      return false;
    }
  }

  private checkPhrase(text?: string): boolean {
    const normalized = text?.toLocaleLowerCase().normalize('NFKD')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\bagents\b/g, 'agent');
    if (!this.active || !normalized || !new RegExp(`(?:^|\\s)${this.phrase}(?:$|\\s)`).test(normalized)) return false;
    this.active = false;
    this.removeSubscriptions();
    ExpoVoiceService?.cancelSpeechRecognition?.().catch(() => {});
    this.onWake();
    return true;
  }

  private finish(errorMessage?: string) {
    if (!this.active) return;
    this.active = false;
    this.removeSubscriptions();
    ExpoVoiceService?.cancelSpeechRecognition?.().catch(() => {});
    this.onEnded();
    if (errorMessage) this.onError(errorMessage);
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
    if (wasActive) this.onEnded();
  }
}
