// Set up test runtime globals
(global as any).__DEV__ = true;

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  AudioSessionCoordinator,
  MicrophoneController,
  type SpeechEngineAdapter,
  type MicShutdownOutcome,
} from '../src/engine/voice/modular';
import { LocalTTSEngine } from '../src/engine/voice/LocalTTSEngine';
import { NativeSpeechEngine } from '../src/engine/voice/NativeSpeechEngine';
import { VoiceSessionController } from '../src/engine/voice/VoiceSessionController';
import { ConversationPipeline } from '../src/features/voice/conversation/ConversationPipeline';
import { useVoiceSessionStore } from '../src/state/useVoiceSessionStore';

describe('Half-Duplex Audio Session Coordination & Echo Prevention', () => {
  let coordinator: AudioSessionCoordinator;

  beforeEach(() => {
    useVoiceSessionStore.getState().resetSession();
    coordinator = AudioSessionCoordinator.getInstance({
      settlingDelayMs: 25,
      stopTimeoutMs: 120,
      isAppActive: () => true,
    });
    coordinator.resetForTests();
  });

  it('stops microphone capture and confirms shutdown before allowing ASSISTANT_SPEAKING', async () => {
    const events: string[] = [];
    const token = await coordinator.beginListening(async (t) => {
      events.push(`startMic:${t}`);
      return true;
    });
    assert.ok(token);
    assert.equal(coordinator.getState(), 'LISTENING');
    assert.equal(coordinator.isAcceptingRecognitionEvent(token), true);

    const speakResult = await coordinator.beginAssistantSpeaking(async () => {
      events.push('stopMic');
      return 'LIFECYCLE_TERMINATED';
    });

    assert.equal(speakResult.allowed, true);
    assert.equal(coordinator.getState(), 'ASSISTANT_SPEAKING');
    assert.equal(coordinator.isAcceptingRecognitionEvent(token), false);
    assert.deepEqual(events, [`startMic:${token}`, 'stopMic']);
  });

  it('rejects recognition callbacks with missing, expired, or mismatched listeningSessionId', async () => {
    const token1 = await coordinator.beginListening(async () => true);
    assert.ok(token1);
    assert.equal(coordinator.isAcceptingRecognitionEvent(undefined), false);
    assert.equal(coordinator.isAcceptingRecognitionEvent(''), false);
    assert.equal(coordinator.isAcceptingRecognitionEvent('wrong-token'), false);
    assert.equal(coordinator.isAcceptingRecognitionEvent(token1), true);

    await coordinator.beginProcessing(async () => 'CANCEL_REQUESTED');
    assert.equal(coordinator.isAcceptingRecognitionEvent(token1), false);

    const token2 = await coordinator.beginListening(async () => true);
    assert.ok(token2 && token2 !== token1);
    assert.equal(coordinator.isAcceptingRecognitionEvent(token1), false);
    assert.equal(coordinator.isAcceptingRecognitionEvent(token2), true);
  });

  it('NativeSpeechEngine drops events with missing or stale listeningSessionId', async () => {
    const engine = NativeSpeechEngine.getInstance();
    const partials: string[] = [];
    const finals: string[] = [];

    const unsub = engine.registerCallbacks({
      onPartialResult: (t) => partials.push(t),
      onFinalResult: (t) => finals.push(t),
    });

    (engine as any).activeListeningSessionId = 'listen-10';
    // Missing sessionId -> rejected
    assert.equal((engine as any).isValidListeningEvent(undefined), false);
    assert.equal((engine as any).isValidListeningEvent(''), false);
    // Stale sessionId -> rejected
    assert.equal((engine as any).isValidListeningEvent('listen-9'), false);
    // Matching sessionId -> accepted
    assert.equal((engine as any).isValidListeningEvent('listen-10'), true);

    await engine.stopListening();
    assert.equal((engine as any).isValidListeningEvent('listen-10'), false);
    assert.deepEqual(partials, []);
    assert.deepEqual(finals, []);
    unsub();
  });

  it('prevents promise-queue deadlock on finishSpeakingAndMaybeResume re-entrancy', async () => {
    await coordinator.beginListening(async () => true);
    await coordinator.beginAssistantSpeaking(async () => 'LIFECYCLE_TERMINATED');

    const resumedToken = await coordinator.finishSpeakingAndMaybeResume({
      outcome: 'COMPLETED',
      continueConversation: true,
      isSessionActive: () => true,
      startMic: async () => true,
    });

    assert.ok(resumedToken, 'Should resume without deadlocking the transition queue');
    assert.equal(coordinator.getState(), 'LISTENING');
  });

  it('endSession() during SETTLING immediately cancels resume and prevents mic restart', async () => {
    coordinator.configure({ settlingDelayMs: 80 });
    await coordinator.beginListening(async () => true);
    await coordinator.beginAssistantSpeaking(async () => 'LIFECYCLE_TERMINATED');

    let micRestarted = false;
    const resumePromise = coordinator.finishSpeakingAndMaybeResume({
      outcome: 'COMPLETED',
      continueConversation: true,
      isSessionActive: () => true,
      startMic: async () => {
        micRestarted = true;
        return true;
      },
    });

    // Wait briefly so coordinator enters SETTLING, then urgently stop session
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(coordinator.getState(), 'SETTLING');

    await coordinator.stopSession(
      async () => 'LIFECYCLE_TERMINATED',
      async () => {}
    );
    const tokenAfterStop = await resumePromise;

    assert.equal(tokenAfterStop, null);
    assert.equal(micRestarted, false);
    assert.equal(coordinator.getState(), 'IDLE');
  });

  it('aborts beginListening if sessionGeneration changes while awaiting mic startup', async () => {
    let resolveStart!: (val: boolean) => void;
    let stopAbortCalled = false;

    const listenPromise = coordinator.beginListening(
      () =>
        new Promise<boolean>((res) => {
          resolveStart = res;
        }),
      async () => {
        stopAbortCalled = true;
        return 'LIFECYCLE_TERMINATED';
      }
    );

    await new Promise((r) => setTimeout(r, 10));
    assert.equal(coordinator.getState(), 'STARTING_LISTENING');

    // Urgent cancellation while mic startup is in flight
    coordinator.cancelPendingOperationsUrgent();
    resolveStart(true);

    const token = await listenPromise;
    assert.equal(token, null);
    assert.equal(stopAbortCalled, true);
    assert.equal(coordinator.getActiveListeningToken(), null);
  });

  it('refuses ASSISTANT_SPEAKING when microphone shutdown returns TIMEOUT or FAILED', async () => {
    await coordinator.beginListening(async () => true);

    const timeoutRes = await coordinator.beginAssistantSpeaking(async () => 'TIMEOUT');
    assert.equal(timeoutRes.allowed, false);
    assert.equal(timeoutRes.shutdownOutcome, 'TIMEOUT');
    assert.equal(coordinator.getState(), 'IDLE');

    await coordinator.beginListening(async () => true);
    const failedRes = await coordinator.beginAssistantSpeaking(async () => 'FAILED');
    assert.equal(failedRes.allowed, false);
    assert.equal(failedRes.shutdownOutcome, 'FAILED');
    assert.equal(coordinator.getState(), 'IDLE');
  });

  it('MicrophoneController.stopCaptureAndAwait returns TIMEOUT if engine hangs', async () => {
    const hangingEngine: SpeechEngineAdapter = {
      startListening: async () => true,
      stopListening: () => new Promise<MicShutdownOutcome>(() => {}),
    };
    const mic = new MicrophoneController(hangingEngine);
    await mic.startCapture('en-US', 'listen-1');
    const outcome = await mic.stopCaptureAndAwait(40);
    assert.equal(outcome, 'TIMEOUT');
  });

  it('does not restart microphone when continuousMode is false or app is backgrounded', async () => {
    let isActive = true;
    coordinator.configure({ isAppActive: () => isActive, settlingDelayMs: 10 });

    await coordinator.beginListening(async () => true);
    await coordinator.beginAssistantSpeaking(async () => 'LIFECYCLE_TERMINATED');

    let micStarted = false;
    const t1 = await coordinator.finishSpeakingAndMaybeResume({
      outcome: 'COMPLETED',
      continueConversation: false,
      isSessionActive: () => true,
      startMic: async () => {
        micStarted = true;
        return true;
      },
    });
    assert.equal(t1, null);
    assert.equal(micStarted, false);
    assert.equal(coordinator.getState(), 'IDLE');

    await coordinator.beginListening(async () => true);
    await coordinator.beginAssistantSpeaking(async () => 'LIFECYCLE_TERMINATED');
    isActive = false;

    const t2 = await coordinator.finishSpeakingAndMaybeResume({
      outcome: 'COMPLETED',
      continueConversation: true,
      isSessionActive: () => true,
      startMic: async () => {
        micStarted = true;
        return true;
      },
    });
    assert.equal(t2, null);
    assert.equal(micStarted, false);
    assert.equal(coordinator.getState(), 'IDLE');
  });

  it('LocalTTSEngine enforces single active playbackId and supersedes concurrent TTS', async () => {
    const tts = LocalTTSEngine.getInstance();
    const outcomes: Array<{ id: string; outcome: string }> = [];

    const id1 = await tts.beginStreamingSpeech((outcome, id) => {
      outcomes.push({ id, outcome });
    });
    assert.equal(tts.getActivePlaybackId(), id1);

    // Second concurrent TTS supersedes the first
    const id2 = await tts.beginStreamingSpeech((outcome, id) => {
      outcomes.push({ id, outcome });
    });
    assert.notEqual(id1, id2);
    assert.equal(tts.getActivePlaybackId(), id2);
    assert.ok(outcomes.some((o) => o.id === id1 && o.outcome === 'SUPERSEDED'));

    tts.cancelStreamingSpeech();
    assert.equal(tts.getActivePlaybackId(), null);
    assert.ok(outcomes.some((o) => o.id === id2 && o.outcome === 'CANCELLED'));
  });

  it('VoiceSessionController ignores TTS echo transcripts during speaking and supports tap-to-interrupt', async () => {
    const controller = VoiceSessionController.getInstance();
    controller.dispatch({ type: 'END_SESSION' });

    let processorCalls = 0;
    controller.setUtteranceProcessor(async () => {
      processorCalls += 1;
      return 'What time is it?';
    });

    controller.dispatch({ type: 'START_SESSION', sessionId: 'sess-echo' });
    controller.dispatch({ type: 'FINAL_TRANSCRIPT', text: 'Hello', requestId: 'req-echo' });
    await controller.handleResponseReady('What can I help you with today?', 'req-echo');

    assert.equal(controller.getState().status, 'speaking');

    // Simulated speaker bleed during TTS (even with queryStarter 'What') must be ignored
    controller.handlePartialTranscript('What can I help you with');
    await controller.handleFinalTranscript('What can I help you with today?');
    assert.equal(processorCalls, 0, 'TTS echo must never trigger a new utterance');
    assert.equal(controller.getState().status, 'speaking');

    // Tap-to-interrupt cleanly stops playback and starts fresh listening
    await controller.interruptAssistant('user_action');
    assert.equal(controller.getState().status, 'listening');
    await controller.endSession();
  });

  it('ConversationPipeline requires explicit DI and coordinates mic shutdown before TTS', () => {
    const pipeline = new ConversationPipeline({ audioCoordinator: coordinator });
    assert.ok(pipeline);
    const source = fs.readFileSync(
      path.join(__dirname, '../src/features/voice/conversation/ConversationPipeline.ts'),
      'utf8'
    );
    assert.ok(source.includes('audioCoordinator.beginAssistantSpeaking'));
  });

  it('native Kotlin modules enforce listeningSessionId, OnDestroy cleanup, and half-duplex overlay TTS', () => {
    const expoMod = fs.readFileSync(
      path.join(__dirname, '../modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/ExpoVoiceServiceModule.kt'),
      'utf8'
    );
    assert.ok(expoMod.includes('activeListeningSessionId'));
    assert.ok(expoMod.includes('LIFECYCLE_TERMINATED'));
    assert.ok(expoMod.includes('CANCEL_REQUESTED'));
    assert.ok(expoMod.includes('OnDestroy'));

    const overlayMgr = fs.readFileSync(
      path.join(__dirname, '../modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/AssistantOverlayManager.kt'),
      'utf8'
    );
    assert.equal(overlayMgr.includes('startBargeInListener(context)'), false);
    assert.equal(overlayMgr.includes('android.speech.SpeechRecognizer'), false);
    assert.equal(overlayMgr.includes('android.speech.tts.TextToSpeech'), false);

    const sessionSvc = fs.readFileSync(
      path.join(__dirname, '../modules/expo-voice-service/android/src/main/java/expo/modules/voiceservice/LocalAssistantSessionService.kt'),
      'utf8'
    );
    assert.ok(sessionSvc.includes('recognizer?.cancel()'));
  });
});
