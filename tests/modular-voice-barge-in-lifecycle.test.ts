// Set up test runtime globals
(global as any).__DEV__ = true;

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  ResponseController,
  AudioPlaybackController,
  InterruptionController,
  MicrophoneController,
  type TTSEngineAdapter,
  type SpeechEngineAdapter,
} from '../src/engine/voice/modular';
import { VoiceSessionController } from '../src/engine/voice/VoiceSessionController';
import { useVoiceSessionStore } from '../src/state/useVoiceSessionStore';

describe('Modular Voice Architecture: Barge-in & Playback Lifecycle', () => {
  beforeEach(() => {
    useVoiceSessionStore.getState().resetSession();
    ResponseController.getInstance().clear();
  });

  describe('1. ResponseController (Turn & Invalidation Management)', () => {
    it('creates unique active response tokens with functional AbortController', () => {
      const controller = ResponseController.getInstance();
      const token1 = controller.startNewResponse('session-1');

      assert.ok(token1.responseId.startsWith('resp-'));
      assert.equal(token1.sessionId, 'session-1');
      assert.equal(token1.isCancelled, false);
      assert.equal(token1.abortController.signal.aborted, false);
      assert.equal(controller.isResponseActive(token1.responseId), true);
      assert.equal(controller.validateAsyncResult(token1.responseId), true);
    });

    it('supersedes previous response when a new response starts', () => {
      const controller = ResponseController.getInstance();
      const token1 = controller.startNewResponse('session-1');
      assert.equal(controller.isResponseActive(token1.responseId), true);

      const token2 = controller.startNewResponse('session-1');
      assert.notEqual(token1.responseId, token2.responseId);
      assert.equal(token1.abortController.signal.aborted, true, 'Token 1 should be aborted');
      assert.equal(controller.isResponseActive(token1.responseId), false, 'Token 1 is no longer active');
      assert.equal(controller.validateAsyncResult(token1.responseId), false, 'Token 1 results must be rejected');

      assert.equal(controller.isResponseActive(token2.responseId), true);
      assert.equal(controller.validateAsyncResult(token2.responseId), true);
    });

    it('cancels active response and notifies listeners on cancellation', () => {
      const controller = ResponseController.getInstance();
      const token = controller.startNewResponse('session-1');

      let notifiedId = '';
      let notifiedReason = '';
      const unsub = controller.onCancelled((id, reason) => {
        notifiedId = id;
        notifiedReason = reason;
      });

      const cancelled = controller.cancelCurrentResponse('User barge-in');
      assert.equal(cancelled, true);
      assert.equal(token.abortController.signal.aborted, true);
      assert.equal(controller.isResponseActive(token.responseId), false);
      assert.equal(notifiedId, token.responseId);
      assert.equal(notifiedReason, 'User barge-in');
      unsub();
    });
  });

  describe('2. AudioPlaybackController (Decoupled Playback Lifecycle)', () => {
    it('plays speech, tracks isPlaying state, and completes naturally', async () => {
      let speechDoneCb: (() => void) | undefined;
      let spokenText = '';

      const mockTts: TTSEngineAdapter = {
        speak: async (text: string, onDone?: () => void) => {
          spokenText = text;
          speechDoneCb = onDone;
          return true;
        },
        stop: async () => {},
        fadeOut: async () => {},
        cancelStreamingSpeech: () => {},
        isCurrentlySpeaking: () => false,
      };

      const playback = new AudioPlaybackController(mockTts);
      let completionFired = false;
      let completionEvent: any = null;

      playback.onPlaybackComplete((event) => {
        completionFired = true;
        completionEvent = event;
      });

      const started = await playback.play('Hello, how can I help you today?', { responseId: 'resp-101' });
      assert.equal(started, true);
      assert.equal(playback.getIsPlaying(), true);
      assert.equal(spokenText, 'Hello, how can I help you today?');

      // Trigger natural TTS completion
      assert.ok(speechDoneCb, 'onDone callback must be registered');
      speechDoneCb!();

      assert.equal(completionFired, true);
      assert.equal(completionEvent.responseId, 'resp-101');
      assert.equal(completionEvent.completedNaturally, true);
      assert.equal(completionEvent.interrupted, false);
      assert.equal(playback.getIsPlaying(), false);
    });

    it('immediately stops playback on stop() and marks as interrupted', async () => {
      let stoppedCalled = false;
      const mockTts: TTSEngineAdapter = {
        speak: async () => true,
        stop: async () => {
          stoppedCalled = true;
        },
        fadeOut: async () => {},
        isCurrentlySpeaking: () => false,
      };

      const playback = new AudioPlaybackController(mockTts);
      let completionEvent: any = null;
      playback.onPlaybackComplete((ev) => {
        completionEvent = ev;
      });

      await playback.play('This is a long sentence being spoken...', { responseId: 'resp-102' });
      assert.equal(playback.getIsPlaying(), true);

      await playback.stop('User barge-in');
      assert.equal(stoppedCalled, true);
      assert.equal(playback.getIsPlaying(), false);
      assert.ok(completionEvent);
      assert.equal(completionEvent.completedNaturally, false);
      assert.equal(completionEvent.interrupted, true);
    });

    it('safety watchdog recovers state if native TTS driver drops completion', async () => {
      const mockTts: TTSEngineAdapter = {
        speak: async () => true, // Drops completion callback and never calls onDone
        stop: async () => {},
        isCurrentlySpeaking: () => false,
      };

      const playback = new AudioPlaybackController(mockTts);
      let completionEvent: any = null;
      playback.onPlaybackComplete((ev) => {
        completionEvent = ev;
      });

      // Pass a very short watchdog timeout for fast unit testing
      await playback.play('Short test', { responseId: 'resp-wd', watchdogTimeoutMs: 50 });
      assert.equal(playback.getIsPlaying(), true);

      // Wait for watchdog to trigger
      await new Promise((r) => setTimeout(r, 80));

      assert.equal(playback.getIsPlaying(), false, 'Watchdog must recover playback from stuck state');
      assert.ok(completionEvent);
      assert.equal(completionEvent.responseId, 'resp-wd');
    });
  });

  describe('3. InterruptionController & Barge-in Flow', () => {
    it('triggers barge-in at ANY word without keyword or boundary restrictions', async () => {
      let speaking = true;
      const mockTts: TTSEngineAdapter = {
        speak: async () => {
          speaking = true;
          return true;
        },
        stop: async () => {
          speaking = false;
        },
        isCurrentlySpeaking: () => speaking,
      };
      const playback = new AudioPlaybackController(mockTts);
      const responseCtrl = ResponseController.getInstance();
      const interruption = new InterruptionController(playback, responseCtrl);

      // Start playing
      await playback.play('Your appointment is scheduled for tomorrow at two PM', { responseId: 'resp-1' });

      // Case A: Standard interruption words trigger barge-in
      assert.equal(interruption.shouldTriggerBargeIn('stop'), true);
      assert.equal(interruption.shouldTriggerBargeIn('cancel'), true);
      assert.equal(interruption.shouldTriggerBargeIn('wait'), true);

      // Case B: Arbitrary words with NO keyword boundaries immediately trigger barge-in
      assert.equal(interruption.shouldTriggerBargeIn('friday'), true);
      assert.equal(interruption.shouldTriggerBargeIn('actually'), true);
      assert.equal(interruption.shouldTriggerBargeIn('tomorrow'), true);
      assert.equal(interruption.shouldTriggerBargeIn('blue'), true);
      assert.equal(interruption.shouldTriggerBargeIn('pizza'), true);
      assert.equal(interruption.shouldTriggerBargeIn('can we reschedule'), true);

      // Case C: Raw speech onset (empty transcript) also triggers barge-in
      assert.equal(interruption.shouldTriggerBargeIn(''), true);

      await playback.stop();

      // Case D: When not playing, barge-in is not active
      assert.equal(interruption.shouldTriggerBargeIn('pizza'), false);
    });

    it('executes 6-step barge-in sequence: audio stops, response cancelled, event emitted', async () => {
      let ttsStopped = false;
      let ttsFadedOut = false;
      let currentlySpeaking = true;

      const mockTts: TTSEngineAdapter = {
        speak: async () => {
          currentlySpeaking = true;
          return true;
        },
        stop: async () => {
          ttsStopped = true;
          currentlySpeaking = false;
        },
        fadeOut: async () => {
          ttsFadedOut = true;
          currentlySpeaking = false;
        },
        isCurrentlySpeaking: () => currentlySpeaking,
      };

      const playback = new AudioPlaybackController(mockTts);
      const responseCtrl = ResponseController.getInstance();
      const token = responseCtrl.startNewResponse('sess-1');

      const interruption = new InterruptionController(playback, responseCtrl);
      let interruptionNotified = false;

      interruption.onInterruption((ev) => {
        interruptionNotified = true;
        assert.equal(ev.interruptedFrom, 'speaking');
        assert.equal(ev.reason, 'user_speech');
      });

      await playback.play('Speaking response...', { responseId: token.responseId });
      assert.equal(playback.getIsPlaying(), true);

      // Trigger barge-in
      const event = await interruption.triggerBargeIn('speaking', 'user_speech');

      assert.equal(token.abortController.signal.aborted, true, 'Active response generation must be aborted');
      assert.equal(responseCtrl.isResponseActive(token.responseId), false, 'Token must be invalidated');
      assert.ok(ttsFadedOut || ttsStopped, 'Audio playback must be stopped');
      assert.equal(playback.getIsPlaying(), false, 'Playback isPlaying must be false');
      assert.equal(interruptionNotified, true, 'Interruption listener was called');
      assert.equal(event.cancelledResponseId, token.responseId);
    });
  });

  describe('4. Full VoiceSessionController Integration (Barge-in & Stuck State Fixes)', () => {
    it('never remains stuck in speaking after playback finishes', async () => {
      const controller = VoiceSessionController.getInstance();

      // Reset to idle
      controller.dispatch({ type: 'END_SESSION' });
      assert.equal(controller.getState().status, 'idle');

      // Start session -> listening
      controller.dispatch({ type: 'START_SESSION', sessionId: 'sess-int-1' });
      assert.equal(controller.getState().status, 'listening');

      // Final transcript -> thinking
      controller.dispatch({ type: 'FINAL_TRANSCRIPT', text: 'What is the time?', requestId: 'req-1' });
      assert.equal(controller.getState().status, 'thinking');

      // Response ready -> speaking
      controller.dispatch({ type: 'RESPONSE_READY', text: 'It is 7 PM.', requestId: 'req-1' });
      assert.equal(controller.getState().status, 'speaking');
      assert.equal(useVoiceSessionStore.getState().status, 'SPEAKING');

      // Playback finishes
      controller.handlePlaybackFinished('req-1');

      // In continuous mode, transitions to follow_up (ready to listen), NOT stuck in speaking
      const stateAfterPlayback = controller.getState().status;
      assert.notEqual(stateAfterPlayback, 'speaking', 'Must NOT remain stuck in speaking');
      assert.ok(stateAfterPlayback === 'follow_up' || stateAfterPlayback === 'listening');
      assert.notEqual(useVoiceSessionStore.getState().status, 'SPEAKING');
    });

    it('barge-in during speaking immediately interrupts audio, cancels response, and returns to listening', async () => {
      const controller = VoiceSessionController.getInstance();

      // Setup speaking state
      controller.dispatch({ type: 'END_SESSION' });
      controller.dispatch({ type: 'START_SESSION', sessionId: 'sess-barge-1' });
      controller.dispatch({ type: 'FINAL_TRANSCRIPT', text: 'Tell me a story', requestId: 'req-barge' });
      controller.dispatch({ type: 'RESPONSE_READY', text: 'Once upon a time in a faraway galaxy...', requestId: 'req-barge' });

      assert.equal(controller.getState().status, 'speaking');
      assert.equal(useVoiceSessionStore.getState().status, 'SPEAKING');

      // User starts speaking: "Stop, cancel that"
      await controller.interruptAssistant('user_speech');

      // State must immediately be listening (ready for user speech)
      const afterBargeIn = controller.getState().status;
      assert.equal(afterBargeIn, 'listening', 'Must immediately transition to listening');
      assert.equal(useVoiceSessionStore.getState().status, 'LISTENING');

      // Any late playback completion event for the old response must be safely ignored
      controller.handlePlaybackFinished('req-barge');
      assert.equal(controller.getState().status, 'listening', 'Late completion must not alter current listening state');
    });

    it('partial transcript with interruption keyword during speaking immediately triggers barge-in', async () => {
      const controller = VoiceSessionController.getInstance();

      // Setup speaking state
      controller.dispatch({ type: 'END_SESSION' });
      controller.dispatch({ type: 'START_SESSION', sessionId: 'sess-barge-keyword' });
      controller.dispatch({ type: 'FINAL_TRANSCRIPT', text: 'Play music', requestId: 'req-music' });
      controller.dispatch({ type: 'RESPONSE_READY', text: 'Now playing your favorite playlist on Spotify...', requestId: 'req-music' });

      assert.equal(controller.getState().status, 'speaking');

      // User says "Stop" while assistant is speaking
      controller.handlePartialTranscript('stop');

      // Allow async interruption to process
      await new Promise((r) => setTimeout(r, 20));

      const statusAfterKeyword = controller.getState().status;
      assert.equal(statusAfterKeyword, 'listening', 'Interruption keyword must trigger transition to listening');
      assert.equal(useVoiceSessionStore.getState().status, 'LISTENING');
    });

    it('partial transcript with new query during speaking immediately triggers barge-in', async () => {
      const controller = VoiceSessionController.getInstance();

      // Setup speaking state
      controller.dispatch({ type: 'END_SESSION' });
      controller.dispatch({ type: 'START_SESSION', sessionId: 'sess-barge-query' });
      controller.dispatch({ type: 'FINAL_TRANSCRIPT', text: 'Check weather', requestId: 'req-weather' });
      controller.dispatch({ type: 'RESPONSE_READY', text: 'The temperature today is seventy-five degrees with clear skies...', requestId: 'req-weather' });

      assert.equal(controller.getState().status, 'speaking');

      // User interrupts: "What about tomorrow?"
      controller.handlePartialTranscript('what about tomorrow');

      await new Promise((r) => setTimeout(r, 20));

      const statusAfterQuery = controller.getState().status;
      assert.equal(statusAfterQuery, 'listening', 'New user query must trigger transition to listening');
      assert.equal(useVoiceSessionStore.getState().status, 'LISTENING');
    });

    it('partial transcript with ANY arbitrary word during speaking immediately triggers barge-in without boundaries', async () => {
      const controller = VoiceSessionController.getInstance();

      // Setup speaking state
      controller.dispatch({ type: 'END_SESSION' });
      controller.dispatch({ type: 'START_SESSION', sessionId: 'sess-barge-any-word' });
      controller.dispatch({ type: 'FINAL_TRANSCRIPT', text: 'Schedule appointment', requestId: 'req-any' });
      controller.dispatch({ type: 'RESPONSE_READY', text: 'Your appointment is scheduled for tomorrow at 2 PM...', requestId: 'req-any' });

      assert.equal(controller.getState().status, 'speaking');

      // User interrupts with an arbitrary word: "Friday"
      controller.handlePartialTranscript('Friday');

      await new Promise((r) => setTimeout(r, 20));

      const statusAfterWord = controller.getState().status;
      assert.equal(statusAfterWord, 'listening', 'Any arbitrary word must trigger transition to listening');
      assert.equal(useVoiceSessionStore.getState().status, 'LISTENING');
      assert.equal(useVoiceSessionStore.getState().partialTranscript, 'Friday', 'Spoken word must be preserved in transcript');
    });

    it('stale playback completion callback arriving after new turn has started VAD/thinking does not abort the new turn', async () => {
      const controller = VoiceSessionController.getInstance();

      // Reset to idle
      controller.dispatch({ type: 'END_SESSION' });
      assert.equal(controller.getState().status, 'idle');

      // Turn 1 starts and reaches speaking
      controller.dispatch({ type: 'START_SESSION', sessionId: 'sess-turn-test' });
      controller.dispatch({ type: 'FINAL_TRANSCRIPT', text: 'First query', requestId: 'req-turn-1' });
      controller.dispatch({ type: 'RESPONSE_READY', text: 'This is the first answer.', requestId: 'req-turn-1' });
      assert.equal(controller.getState().status, 'speaking');
      assert.equal(controller.getState().requestId, 'req-turn-1');

      // User barges in -> moves to listening
      await controller.interruptAssistant('user_speech');
      assert.equal(controller.getState().status, 'listening');

      // New turn 2 initiates VAD endpointing and moves to thinking
      controller.dispatch({ type: 'FINAL_TRANSCRIPT', text: 'Second query after barge-in', requestId: 'req-turn-2' });
      assert.equal(controller.getState().status, 'thinking');
      assert.equal(controller.getState().requestId, 'req-turn-2');

      // Stale playback completion from turn 1 arrives while turn 2 is thinking
      controller.handlePlaybackFinished('req-turn-1');

      // The new turn must NOT be aborted; state must remain thinking with req-turn-2
      assert.equal(controller.getState().status, 'thinking', 'Turn 2 thinking must not be aborted by stale completion');
      assert.equal(controller.getState().requestId, 'req-turn-2');

      // Turn 2 response arrives -> speaking
      controller.dispatch({ type: 'RESPONSE_READY', text: 'This is the second answer.', requestId: 'req-turn-2' });
      assert.equal(controller.getState().status, 'speaking');
      assert.equal(controller.getState().requestId, 'req-turn-2');

      // Stale playback completion from turn 1 arrives AGAIN while turn 2 is speaking
      controller.handlePlaybackFinished('req-turn-1');

      // Turn 2 must NOT be aborted; state must remain speaking with req-turn-2
      assert.equal(controller.getState().status, 'speaking', 'Turn 2 speaking must not be aborted by stale completion');
      assert.equal(controller.getState().requestId, 'req-turn-2');

      // Turn 2 completion arrives -> transitions to follow_up / listening
      controller.handlePlaybackFinished('req-turn-2');
      assert.notEqual(controller.getState().status, 'speaking');
    });
  });
});
