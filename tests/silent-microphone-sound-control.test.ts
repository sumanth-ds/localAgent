import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AppSoundController,
  AudioFeedbackManager,
  NativeEarconController,
  resolveEffectiveAudioPolicy,
} from '../src/engine/voice/AudioFeedbackManager';
import {
  MicrophoneController,
  type SpeechEngineAdapter,
} from '../src/engine/voice/modular/MicrophoneController';
import { SherpaSpeechEngine } from '../src/engine/voice/SherpaSpeechEngine';
import { useSettingsStore } from '../src/state/useSettingsStore';
import { useSpeechPreferencesStore } from '../src/state/useSpeechPreferencesStore';
import {
  DOWNLOAD_CHANNEL_AUDIBLE_ID,
  DOWNLOAD_CHANNEL_SILENT_ID,
  selectDownloadNotificationChannel,
} from '../src/utils/DownloadNotificationService';

function resetAudioSettings() {
  useSettingsStore.setState({
    silentMicrophoneMode: false,
    micStartSoundEnabled: false,
    micStopSoundEnabled: false,
    recordingNotificationSoundEnabled: false,
    audioFeedbackEnabled: true,
    generalNotificationSoundEnabled: true,
  });
}

test('Silent mode suppresses mic cues while preserving individual preferences and TTS/notification independence', () => {
  resetAudioSettings();
  useSettingsStore.getState().setMicStartSoundEnabled(true);
  useSettingsStore.getState().setMicStopSoundEnabled(true);
  useSettingsStore.getState().setRecordingNotificationSoundEnabled(true);
  useSettingsStore.getState().setAudioFeedback(true);
  useSettingsStore.getState().setGeneralNotificationSoundEnabled(true);

  const appSounds = new AppSoundController(250);
  const manager = new AudioFeedbackManager(appSounds, new NativeEarconController(() => null));

  // Silent mode ON
  useSettingsStore.getState().setSilentMicrophoneMode(true);
  const silentPolicy = manager.getEffectivePolicy();
  assert.equal(silentPolicy.allowMicStartSound, false);
  assert.equal(silentPolicy.allowMicStopSound, false);
  assert.equal(silentPolicy.allowRecordingNotificationSound, false);
  assert.equal(silentPolicy.suppressStartEarcon, true);
  assert.equal(silentPolicy.suppressStopEarcon, true);
  assert.equal(manager.shouldPlayVoiceResponse(), true);
  assert.equal(manager.shouldPlayGeneralNotification(), true);

  assert.equal(manager.playCue('mic_start', 1000), false);
  assert.equal(manager.playCue('mic_stop', 1000), false);
  assert.equal(manager.playCue('recording_notice', 1000), false);

  // Silent mode OFF -> preserved individual toggles take effect again
  useSettingsStore.getState().setSilentMicrophoneMode(false);
  const activePolicy = manager.getEffectivePolicy();
  assert.equal(activePolicy.allowMicStartSound, true);
  assert.equal(activePolicy.allowMicStopSound, true);
  assert.equal(activePolicy.allowRecordingNotificationSound, true);
  assert.equal(manager.playCue('mic_start', 2000), true);
  assert.equal(manager.playCue('mic_stop', 2000), true);
});

test('Start sound and stop sound are independently configurable', () => {
  resetAudioSettings();
  useSettingsStore.getState().setSilentMicrophoneMode(false);
  useSettingsStore.getState().setMicStartSoundEnabled(false);
  useSettingsStore.getState().setMicStopSoundEnabled(true);

  const policy = resolveEffectiveAudioPolicy({
    silentMicrophoneMode: false,
    micStartSoundEnabled: false,
    micStopSoundEnabled: true,
    recordingNotificationSoundEnabled: false,
    voiceResponseSoundEnabled: true,
    generalNotificationSoundEnabled: true,
  });

  assert.equal(policy.allowMicStartSound, false);
  assert.equal(policy.suppressStartEarcon, true);
  assert.equal(policy.allowMicStopSound, true);
  assert.equal(policy.suppressStopEarcon, false);
});

test('Rapid repeated start/stop interactions do not generate duplicate cues', () => {
  resetAudioSettings();
  useSettingsStore.getState().setMicStartSoundEnabled(true);
  const appSounds = new AppSoundController(250);

  assert.equal(appSounds.playCue('mic_start', 1000), true);
  assert.equal(appSounds.playCue('mic_start', 1050), false);
  assert.equal(appSounds.playCue('mic_start', 1200), false);
  assert.equal(appSounds.playCue('mic_start', 1300), true);
});

test('NativeEarconController serializes updates, drops stale versions, and survives bridge errors', async () => {
  const calls: Array<{ start: boolean; stop: boolean }> = [];
  let releaseFirst!: () => void;
  let callIndex = 0;

  const controller = new NativeEarconController(() => ({
    setMicSoundPolicy: async (suppressStart, suppressStop) => {
      callIndex += 1;
      if (callIndex === 1) {
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
      calls.push({ start: suppressStart, stop: suppressStop });
      return true;
    },
  }));

  const p1 = controller.syncPolicy(
    resolveEffectiveAudioPolicy({
      silentMicrophoneMode: true,
      micStartSoundEnabled: false,
      micStopSoundEnabled: false,
      recordingNotificationSoundEnabled: false,
      voiceResponseSoundEnabled: true,
      generalNotificationSoundEnabled: true,
    })
  );
  const p2 = controller.syncPolicy(
    resolveEffectiveAudioPolicy({
      silentMicrophoneMode: false,
      micStartSoundEnabled: true,
      micStopSoundEnabled: false,
      recordingNotificationSoundEnabled: false,
      voiceResponseSoundEnabled: true,
      generalNotificationSoundEnabled: true,
    })
  );

  // p1 was superseded by p2 while queued; release p1 and verify only latest policy applies
  await new Promise((resolve) => setTimeout(resolve, 10));
  releaseFirst?.();
  await Promise.all([p1, p2]);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { start: false, stop: true });

  // Throwing bridge never crashes
  const failingController = new NativeEarconController(() => ({
    setMicSoundPolicy: async () => {
      throw new Error('Native bridge unavailable');
    },
  }));
  const ok = await failingController.syncPolicy(
    resolveEffectiveAudioPolicy({
      silentMicrophoneMode: true,
      micStartSoundEnabled: false,
      micStopSoundEnabled: false,
      recordingNotificationSoundEnabled: false,
      voiceResponseSoundEnabled: true,
      generalNotificationSoundEnabled: true,
    })
  );
  assert.equal(ok, false);
});

test('MicrophoneController enforces permission check, session IDs, and cleanup on stop/destroy', async () => {
  resetAudioSettings();
  let startCount = 0;
  let stopCount = 0;

  const deniedEngine: SpeechEngineAdapter = {
    checkPermission: async () => false,
    startListening: async () => {
      startCount += 1;
      return true;
    },
    stopListening: async () => {
      stopCount += 1;
      return true;
    },
  };

  const deniedMic = new MicrophoneController(deniedEngine);
  assert.equal(await deniedMic.startCapture(), false);
  assert.equal(deniedMic.getMicState(), 'ERROR');
  assert.equal(startCount, 0);

  // Concurrent start + stop invalidates stale session
  let resolveStart!: (val: boolean) => void;
  const raceEngine: SpeechEngineAdapter = {
    checkPermission: async () => true,
    startListening: () =>
      new Promise<boolean>((resolve) => {
        resolveStart = resolve;
      }),
    stopListening: async () => {
      stopCount += 1;
      return true;
    },
  };

  const raceMic = new MicrophoneController(raceEngine);
  const startPromise = raceMic.startCapture('en-US');
  await new Promise((resolve) => setTimeout(resolve, 10));
  const stopPromise = raceMic.stopCapture();
  resolveStart?.(true);

  const [started, stopped] = await Promise.all([startPromise, stopPromise]);
  assert.equal(started, false);
  assert.equal(stopped, true);
  assert.equal(raceMic.getMicState(), 'INACTIVE');
  assert.equal(raceMic.getActiveSessionId(), null);
  assert.ok(stopCount >= 1);

  await raceMic.destroy();
  assert.equal(raceMic.getMicState(), 'INACTIVE');
});

test('Download notification uses separate audible and silent Android channels', () => {
  const audible = selectDownloadNotificationChannel(true);
  assert.equal(audible.channelId, DOWNLOAD_CHANNEL_AUDIBLE_ID);
  assert.equal(audible.sound, 'default');

  const silent = selectDownloadNotificationChannel(false);
  assert.equal(silent.channelId, DOWNLOAD_CHANNEL_SILENT_ID);
  assert.equal(silent.sound, null);
  assert.notEqual(audible.channelId, silent.channelId);
});

test('ExpoVoiceServiceModule does not use global AudioManager stream muting and exposes silent PCM capture', () => {
  const modulePath = path.resolve(
    __dirname,
    '../modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/ExpoVoiceServiceModule.kt'
  );
  const source = fs.readFileSync(modulePath, 'utf8');

  assert.equal(source.includes('ADJUST_MUTE'), false);
  assert.equal(source.includes('ADJUST_UNMUTE'), false);
  assert.equal(source.includes('adjustStreamVolume'), false);
  assert.equal(source.includes('suppressRecognitionEarcons'), false);
  assert.equal(source.includes('AsyncFunction("startPcmCapture")'), true);
  assert.equal(source.includes('AsyncFunction("stopPcmCapture")'), true);
  assert.equal(source.includes('"onAudioPcmChunk"'), true);
});

test('Speech preferences default to automatic so silent Sherpa-ONNX + AudioRecord is preferred when installed', () => {
  const prefs = useSpeechPreferencesStore.getState().preferences;
  assert.equal(prefs.enginePreference, 'automatic');
});

test('SherpaSpeechEngine streams PCM chunks, emits partial/final callbacks, drops stale sessions, and cancels cleanly', async () => {
  const engine = SherpaSpeechEngine.getInstance();
  let released = false;
  let endpointNext = false;

  // Inject mock Sherpa native engine for deterministic unit testing
  (engine as unknown as { isInitialized: boolean }).isInitialized = true;
  (engine as unknown as { sherpaEngine: unknown }).sherpaEngine = {
    createStream: async () => ({
      isReady: async () => false,
      decode: async () => undefined,
      getResult: async () => ({ text: '' }),
      reset: async () => undefined,
      inputFinished: async () => undefined,
      release: async () => {
        released = true;
      },
      processAudioChunk: async () => ({
        result: { text: endpointNext ? 'hello kyvanta' : 'hello' },
        isEndpoint: endpointNext,
      }),
    }),
  };

  const events: string[] = [];
  engine.setCallbacks({
    onSpeechStarted: (sid) => events.push(`start:${sid}`),
    onPartialResult: (text, sid) => events.push(`partial:${sid}:${text}`),
    onSpeechEnded: (sid) => events.push(`end:${sid}`),
    onFinalResult: (text, sid) => events.push(`final:${sid}:${text}`),
  });

  assert.equal(await engine.startListening('sess-1'), true);
  // Stale session chunk must be ignored
  await engine.processAudioChunk([0.1, 0.2], 'sess-stale');
  assert.equal(events.length, 0);

  // Partial chunk
  await engine.processAudioChunk([0.1, 0.2], 'sess-1');
  assert.deepEqual(events, ['start:sess-1', 'partial:sess-1:hello']);

  // Endpoint chunk
  endpointNext = true;
  await engine.processAudioChunk([0.1, 0.2], 'sess-1');
  assert.deepEqual(events, [
    'start:sess-1',
    'partial:sess-1:hello',
    'partial:sess-1:hello kyvanta',
    'end:sess-1',
    'final:sess-1:hello kyvanta',
  ]);
  assert.equal(released, true);
  assert.equal(engine.getState(), 'IDLE');

  // Explicit cancel (emitFinal=false) must not emit final result
  released = false;
  endpointNext = false;
  assert.equal(await engine.startListening('sess-2'), true);
  await engine.stopListening(false);
  assert.equal(released, true);
  assert.equal(engine.getState(), 'IDLE');

  // Clean up mock
  (engine as unknown as { isInitialized: boolean }).isInitialized = false;
  (engine as unknown as { sherpaEngine: unknown }).sherpaEngine = null;
});
