import { useSettingsStore } from '../../state/useSettingsStore';
import { Logger } from '../diagnostics/Logger';

export type AudioCueType =
  | 'mic_start'
  | 'mic_stop'
  | 'recording_notice'
  | 'general_notice';

export interface SoundPolicySnapshot {
  silentMicrophoneMode: boolean;
  micStartSoundEnabled: boolean;
  micStopSoundEnabled: boolean;
  recordingNotificationSoundEnabled: boolean;
  voiceResponseSoundEnabled: boolean;
  generalNotificationSoundEnabled: boolean;
}

export interface EffectiveAudioPolicy {
  allowMicStartSound: boolean;
  allowMicStopSound: boolean;
  allowRecordingNotificationSound: boolean;
  allowVoiceResponseSound: boolean;
  allowGeneralNotificationSound: boolean;
  suppressStartEarcon: boolean;
  suppressStopEarcon: boolean;
}

export interface NativeSoundBridge {
  setMicSoundPolicy?: (suppressStart: boolean, suppressStop: boolean) => Promise<boolean>;
}

const DEFAULT_DEDUPE_WINDOW_MS = 250;

export function resolveEffectiveAudioPolicy(
  snapshot: SoundPolicySnapshot
): EffectiveAudioPolicy {
  const allowMicStartSound = !snapshot.silentMicrophoneMode && snapshot.micStartSoundEnabled;
  const allowMicStopSound = !snapshot.silentMicrophoneMode && snapshot.micStopSoundEnabled;
  const allowRecordingNotificationSound =
    !snapshot.silentMicrophoneMode && snapshot.recordingNotificationSoundEnabled;

  return {
    allowMicStartSound,
    allowMicStopSound,
    allowRecordingNotificationSound,
    allowVoiceResponseSound: snapshot.voiceResponseSoundEnabled,
    allowGeneralNotificationSound: snapshot.generalNotificationSoundEnabled,
    suppressStartEarcon: !allowMicStartSound,
    suppressStopEarcon: !allowMicStopSound,
  };
}

/**
 * Manages application-generated sound cues, deduplication, and independence
 * between microphone feedback, assistant TTS responses, and notifications.
 */
export class AppSoundController {
  private lastCueTimestamps = new Map<AudioCueType, number>();
  private playedCues: Array<{ cue: AudioCueType; timestamp: number }> = [];
  private dedupeWindowMs: number;

  constructor(dedupeWindowMs = DEFAULT_DEDUPE_WINDOW_MS) {
    this.dedupeWindowMs = dedupeWindowMs;
  }

  getEffectivePolicy(): EffectiveAudioPolicy {
    const state = useSettingsStore.getState();
    return resolveEffectiveAudioPolicy({
      silentMicrophoneMode: state.silentMicrophoneMode,
      micStartSoundEnabled: state.micStartSoundEnabled,
      micStopSoundEnabled: state.micStopSoundEnabled,
      recordingNotificationSoundEnabled: state.recordingNotificationSoundEnabled,
      voiceResponseSoundEnabled: state.audioFeedbackEnabled,
      generalNotificationSoundEnabled: state.generalNotificationSoundEnabled,
    });
  }

  shouldPlayVoiceResponse(): boolean {
    return this.getEffectivePolicy().allowVoiceResponseSound;
  }

  shouldPlayGeneralNotification(): boolean {
    return this.getEffectivePolicy().allowGeneralNotificationSound;
  }

  playCue(cue: AudioCueType, now = Date.now()): boolean {
    const policy = this.getEffectivePolicy();
    const allowed =
      cue === 'mic_start'
        ? policy.allowMicStartSound
        : cue === 'mic_stop'
          ? policy.allowMicStopSound
          : cue === 'recording_notice'
            ? policy.allowRecordingNotificationSound
            : policy.allowGeneralNotificationSound;

    if (!allowed) {
      return false;
    }

    const lastTime = this.lastCueTimestamps.get(cue);
    if (typeof lastTime === 'number' && now - lastTime < this.dedupeWindowMs) {
      return false;
    }

    this.lastCueTimestamps.set(cue, now);
    this.playedCues.push({ cue, timestamp: now });
    if (this.playedCues.length > 50) {
      this.playedCues.shift();
    }
    return true;
  }

  getRecentPlayedCues(): Array<{ cue: AudioCueType; timestamp: number }> {
    return [...this.playedCues];
  }

  reset(): void {
    this.lastCueTimestamps.clear();
    this.playedCues = [];
  }
}

/**
 * Tracks native earcon policy updates without mutating global OS audio streams.
 * When using the silent AudioRecord + Sherpa-ONNX pipeline, no platform earcons
 * are generated. When falling back to Android SpeechRecognizer, platform
 * RecognitionService earcons are controlled by the OS speech provider.
 */
export class NativeEarconController {
  private policyVersion = 0;
  private appliedVersion = 0;
  private opQueue: Promise<void> = Promise.resolve();
  private bridgeResolver: () => NativeSoundBridge | null;

  constructor(bridgeResolver?: () => NativeSoundBridge | null) {
    this.bridgeResolver = bridgeResolver ?? NativeEarconController.defaultBridgeResolver;
  }

  private static defaultBridgeResolver(): NativeSoundBridge | null {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require('../../../modules/expo-voice-service/src');
      return (mod.default ?? mod) as NativeSoundBridge;
    } catch {
      return null;
    }
  }

  getAppliedVersion(): number {
    return this.appliedVersion;
  }

  /**
   * Queues a serialized native operation (e.g. policy sync, start, or stop)
   * so native bridge transitions never overlap out of order.
   */
  enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.opQueue.then(operation, operation);
    this.opQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async syncPolicy(policy: EffectiveAudioPolicy): Promise<boolean> {
    const targetVersion = ++this.policyVersion;
    return this.enqueue(async () => {
      // Drop stale policy updates if a newer version has already been queued.
      if (targetVersion < this.policyVersion) {
        return false;
      }
      const bridge = this.bridgeResolver();
      if (!bridge || typeof bridge.setMicSoundPolicy !== 'function') {
        this.appliedVersion = targetVersion;
        return false;
      }
      try {
        const result = await bridge.setMicSoundPolicy(
          policy.suppressStartEarcon,
          policy.suppressStopEarcon
        );
        if (targetVersion >= this.appliedVersion) {
          this.appliedVersion = targetVersion;
        }
        return Boolean(result);
      } catch (err) {
        Logger.warn('NativeEarconController', 'Failed to sync mic sound policy to native bridge', {
          error: err instanceof Error ? err.message : String(err),
        });
        return false;
      }
    });
  }
}

/**
 * Central policy coordinator for all application-generated sounds and native earcon control.
 */
export class AudioFeedbackManager {
  private static instance: AudioFeedbackManager | null = null;
  readonly appSounds: AppSoundController;
  readonly nativeEarcons: NativeEarconController;

  constructor(
    appSounds = new AppSoundController(),
    nativeEarcons = new NativeEarconController()
  ) {
    this.appSounds = appSounds;
    this.nativeEarcons = nativeEarcons;
  }

  static getInstance(): AudioFeedbackManager {
    if (!this.instance) {
      this.instance = new AudioFeedbackManager();
    }
    return this.instance;
  }

  getEffectivePolicy(): EffectiveAudioPolicy {
    return this.appSounds.getEffectivePolicy();
  }

  shouldPlayVoiceResponse(): boolean {
    return this.appSounds.shouldPlayVoiceResponse();
  }

  shouldPlayGeneralNotification(): boolean {
    return this.appSounds.shouldPlayGeneralNotification();
  }

  playCue(cue: AudioCueType, now = Date.now()): boolean {
    return this.appSounds.playCue(cue, now);
  }

  async syncNativePolicy(): Promise<boolean> {
    return this.nativeEarcons.syncPolicy(this.getEffectivePolicy());
  }

  async prepareMicStart(now = Date.now()): Promise<{ cuePlayed: boolean; policySynced: boolean }> {
    const policy = this.getEffectivePolicy();
    const policySynced = await this.nativeEarcons.syncPolicy(policy);
    const cuePlayed = this.appSounds.playCue('mic_start', now);
    return { cuePlayed, policySynced };
  }

  async notifyMicStop(now = Date.now()): Promise<{ cuePlayed: boolean; policySynced: boolean }> {
    const policy = this.getEffectivePolicy();
    const policySynced = await this.nativeEarcons.syncPolicy(policy);
    const cuePlayed = this.appSounds.playCue('mic_stop', now);
    return { cuePlayed, policySynced };
  }
}
