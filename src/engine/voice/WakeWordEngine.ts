import { PermissionsAndroid, Platform } from 'react-native';
import ExpoVoiceService, { eventEmitter } from '../../../modules/expo-voice-service/src';

/** Runs the configured local wake detector; voice turns re-arm it after returning to idle. */
export class WakeWordEngine {
  private active = false;
  private subscriptions: { remove: () => void }[] = [];
  private readyTimer: ReturnType<typeof setTimeout> | null = null;
  private resolveReady: ((ready: boolean) => void) | null = null;

  constructor(
    private onWake: () => void,
    private onEnded: () => void = () => {},
    private onError: (message: string) => void = () => {},
    private onReady: () => void = () => {},
  ) {}

  async startListening(): Promise<boolean> {
    if (this.active) return true;
    if (Platform.OS !== 'android' || !ExpoVoiceService || !eventEmitter) {
      this.onError('The local wake phrase detector is available in the Android app only.');
      return false;
    }
    if (!(await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO))) {
      const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
        this.onError('Allow microphone access to enable Hey Agent.');
        return false;
      }
    }
    this.active = true;
    const emitter = eventEmitter as any;
    const ready = new Promise<boolean>((resolve) => {
      this.resolveReady = resolve;
      this.readyTimer = setTimeout(() => resolve(false), 12_000);
    });
    this.subscriptions = [
      emitter.addListener('onWakeWordReady', () => {
        if (this.active) {
          this.onReady();
          if (this.readyTimer) clearTimeout(this.readyTimer);
          this.readyTimer = null;
          this.resolveReady?.(true);
          this.resolveReady = null;
        }
      }),
      emitter.addListener('onWakeWordDetected', () => this.finish(true)),
      emitter.addListener('onWakeWordError', ({ message }: { message?: string }) => {
        this.finish(false, message || 'The on-device wake phrase detector could not start.');
      }),
    ];

    try {
      if (await ExpoVoiceService.isWakeWordDetectionRunning?.()) {
        if (this.readyTimer) clearTimeout(this.readyTimer);
        this.readyTimer = null;
        this.onReady();
        return true;
      }
      const started = await ExpoVoiceService.startWakeWordDetection();
      if (!started) {
        this.finish(false, 'Could not start the local wake phrase detector. Check microphone permission.');
        return false;
      }
      if (await ExpoVoiceService.isWakeWordDetectionRunning?.()) {
        if (this.readyTimer) clearTimeout(this.readyTimer);
        this.readyTimer = null;
        this.onReady();
        return true;
      }
      // Do not claim the microphone is armed until native AudioRecord has actually started.
      const becameReady = await ready;
      if (!becameReady && this.active) {
        if (await ExpoVoiceService.isWakeWordDetectionRunning?.()) {
          this.onReady();
          return true;
        }
        this.finish(false, 'The wake phrase detector did not become ready. Tap Arm wake phrase to retry.');
      }
      return becameReady;
    } catch {
      this.finish(false, 'Could not start on-device wake phrase detection. Check microphone access and try again.');
      return false;
    }
  }

  async ensureListening(): Promise<boolean> {
    if (!this.active) return this.startListening();
    try {
      const nativeCaptureActive = await ExpoVoiceService?.isWakeWordDetectionRunning?.();
      if (nativeCaptureActive !== false) return true;
    } catch {
      this.onError('Could not verify the local wake phrase detector. Tap Arm wake phrase to retry.');
      return false;
    }

    await this.stopNative(false);
    return this.startListening();
  }

  private finish(woke: boolean, errorMessage?: string) {
    if (!this.active) return;
    this.active = false;
    if (this.readyTimer) clearTimeout(this.readyTimer);
    this.readyTimer = null;
    this.resolveReady?.(false);
    this.resolveReady = null;
    this.removeSubscriptions();
    if (!woke) ExpoVoiceService?.stopWakeWordDetection().catch(() => {});
    this.onEnded();
    if (woke) this.onWake();
    if (errorMessage) this.onError(errorMessage);
  }

  private removeSubscriptions() {
    this.subscriptions.forEach((subscription) => subscription.remove());
    this.subscriptions = [];
  }

  isActive() { return this.active; }

  async stopListening() {
    await this.stopNative(true);
  }

  async pauseListening() {
    await this.stopNative(false);
  }

  private async stopNative(disablePersistedMode: boolean) {
    const wasActive = this.active;
    this.active = false;
    if (this.readyTimer) clearTimeout(this.readyTimer);
    this.readyTimer = null;
    this.resolveReady?.(false);
    this.resolveReady = null;
    this.removeSubscriptions();
    try {
      if (disablePersistedMode) await ExpoVoiceService?.stopWakeWordDetection();
      else await ExpoVoiceService?.pauseWakeWordDetection?.();
    } catch {}
    if (wasActive) this.onEnded();
  }
}
