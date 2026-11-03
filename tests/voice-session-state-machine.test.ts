// Set up test runtime globals
(global as any).__DEV__ = true;

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  type VoiceState,
  type VoiceEvent,
  voiceReducer,
  statePresentation,
  mapInternalErrorToUserFacing,
} from '../src/types/voiceSessionState';
import { VoiceSessionController } from '../src/engine/voice/VoiceSessionController';
import { useVoiceSessionStore } from '../src/state/useVoiceSessionStore';

describe('Kyvanta Single Voice-Session State Machine', () => {

  describe('1. States and Discriminated Union Representation', () => {
    it('initializes in calm idle state', () => {
      const state: VoiceState = { status: 'idle' };
      assert.equal(state.status, 'idle');
      assert.equal(statePresentation[state.status].label, 'Tap to talk');
      assert.equal(statePresentation[state.status].animation, 'idle');
    });

    it('transitions idle -> START_SESSION -> listening with clean transcript', () => {
      const state: VoiceState = { status: 'idle' };
      const next = voiceReducer(state, {
        type: 'START_SESSION',
        sessionId: 'session-100',
      });

      assert.equal(next.status, 'listening');
      if (next.status === 'listening') {
        assert.equal(next.sessionId, 'session-100');
        assert.equal(next.transcript, '');
        assert.equal(next.isFinal, false);
      }
      assert.equal(statePresentation[next.status].label, 'Listening…');
      assert.equal(statePresentation[next.status].animation, 'listening');
    });

    it('accumulates live partial transcripts while in listening state', () => {
      let state: VoiceState = {
        status: 'listening',
        sessionId: 'session-100',
        transcript: '',
        isFinal: false,
      };

      state = voiceReducer(state, {
        type: 'PARTIAL_TRANSCRIPT',
        text: 'Hello',
      });
      assert.equal(state.status, 'listening');
      if (state.status === 'listening') {
        assert.equal(state.transcript, 'Hello');
      }

      state = voiceReducer(state, {
        type: 'PARTIAL_TRANSCRIPT',
        text: 'Hello Kyvanta',
      });
      assert.equal(state.status, 'listening');
      if (state.status === 'listening') {
        assert.equal(state.transcript, 'Hello Kyvanta');
      }
    });

    it('ignores partial transcripts when not in listening state', () => {
      const idleState: VoiceState = { status: 'idle' };
      const res = voiceReducer(idleState, {
        type: 'PARTIAL_TRANSCRIPT',
        text: 'Ghost speech',
      });
      assert.deepEqual(res, idleState);
    });

    it('transitions listening -> FINAL_TRANSCRIPT -> thinking with requestId', () => {
      const state: VoiceState = {
        status: 'listening',
        sessionId: 'session-100',
        transcript: 'Turn on the flashlight',
        isFinal: false,
      };

      const next = voiceReducer(state, {
        type: 'FINAL_TRANSCRIPT',
        text: 'Turn on the flashlight',
        requestId: 'req-200',
      });

      assert.equal(next.status, 'thinking');
      if (next.status === 'thinking') {
        assert.equal(next.sessionId, 'session-100');
        assert.equal(next.transcript, 'Turn on the flashlight');
        assert.equal(next.requestId, 'req-200');
      }
      assert.equal(statePresentation[next.status].label, 'Thinking…');
      assert.equal(statePresentation[next.status].animation, 'thinking');
    });

    it('transitions thinking -> RESPONSE_READY -> speaking with responseText', () => {
      const state: VoiceState = {
        status: 'thinking',
        sessionId: 'session-100',
        transcript: 'Turn on the flashlight',
        requestId: 'req-200',
      };

      const next = voiceReducer(state, {
        type: 'RESPONSE_READY',
        text: 'Flashlight is turned on.',
        requestId: 'req-200',
      });

      assert.equal(next.status, 'speaking');
      if (next.status === 'speaking') {
        assert.equal(next.sessionId, 'session-100');
        assert.equal(next.responseText, 'Flashlight is turned on.');
        assert.equal(next.requestId, 'req-200');
      }
      assert.equal(statePresentation[next.status].label, 'Speaking…');
      assert.equal(statePresentation[next.status].animation, 'speaking');
    });

    it('transitions speaking -> PLAYBACK_FINISHED -> listening when continuousConversation is true', () => {
      const state: VoiceState = {
        status: 'speaking',
        sessionId: 'session-100',
        responseText: 'Flashlight is turned on.',
        requestId: 'req-200',
      };

      const next = voiceReducer(state, {
        type: 'PLAYBACK_FINISHED',
        continueConversation: true,
      });

      assert.equal(next.status, 'listening');
      if (next.status === 'listening') {
        assert.equal(next.sessionId, 'session-100');
        assert.equal(next.transcript, '');
        assert.equal(next.isFinal, false);
      }
    });

    it('transitions speaking -> PLAYBACK_FINISHED -> idle when continuousConversation is false', () => {
      const state: VoiceState = {
        status: 'speaking',
        sessionId: 'session-100',
        responseText: 'Flashlight is turned on.',
        requestId: 'req-200',
      };

      const next = voiceReducer(state, {
        type: 'PLAYBACK_FINISHED',
        continueConversation: false,
      });

      assert.equal(next.status, 'idle');
    });
  });

  describe('2. Interruption Life Cycle (Speaking / Thinking -> Interrupted -> Listening)', () => {
    it('interrupts assistant while speaking upon user speech', () => {
      const state: VoiceState = {
        status: 'speaking',
        sessionId: 'session-100',
        responseText: 'According to your calendar, tomorrow you have…',
        requestId: 'req-200',
      };

      const interrupted = voiceReducer(state, {
        type: 'INTERRUPTED',
        reason: 'user_speech',
      });

      assert.equal(interrupted.status, 'interrupted');
      if (interrupted.status === 'interrupted') {
        assert.equal(interrupted.sessionId, 'session-100');
        assert.equal(interrupted.interruptedFrom, 'speaking');
        assert.equal(interrupted.reason, 'user_speech');
      }
      assert.equal(statePresentation[interrupted.status].label, 'Listening to you…');
      assert.equal(statePresentation[interrupted.status].animation, 'interrupted');

      // Interrupted state promptly transitions to listening as soon as microphone is ready
      const resumed = voiceReducer(interrupted, { type: 'MICROPHONE_READY' });
      assert.equal(resumed.status, 'listening');
      if (resumed.status === 'listening') {
        assert.equal(resumed.sessionId, 'session-100');
        assert.equal(resumed.transcript, '');
      }
    });

    it('interrupts assistant while thinking upon user tap/action', () => {
      const state: VoiceState = {
        status: 'thinking',
        sessionId: 'session-100',
        transcript: 'Long search query…',
        requestId: 'req-200',
      };

      const interrupted = voiceReducer(state, {
        type: 'INTERRUPTED',
        reason: 'user_action',
      });

      assert.equal(interrupted.status, 'interrupted');
      if (interrupted.status === 'interrupted') {
        assert.equal(interrupted.interruptedFrom, 'thinking');
        assert.equal(interrupted.reason, 'user_action');
      }

      const resumed = voiceReducer(interrupted, { type: 'MICROPHONE_READY' });
      assert.equal(resumed.status, 'listening');
    });

    it('does not trigger interruption when idle or already listening', () => {
      const idleState: VoiceState = { status: 'idle' };
      const afterIdle = voiceReducer(idleState, { type: 'INTERRUPTED', reason: 'user_speech' });
      assert.deepEqual(afterIdle, idleState);

      const listeningState: VoiceState = {
        status: 'listening',
        sessionId: 'session-100',
        transcript: 'Talking…',
        isFinal: false,
      };
      const afterListening = voiceReducer(listeningState, { type: 'INTERRUPTED', reason: 'user_speech' });
      assert.deepEqual(afterListening, listeningState);
    });
  });

  describe('3. Error Handling & Human-Friendly Mapping', () => {
    it('maps raw microphone permission errors to actionable guidance', () => {
      const mapped = mapInternalErrorToUserFacing('MIC_PERMISSION_DENIED', 'RECORD_AUDIO permission was denied by user');
      assert.equal(mapped.message, 'Microphone access is needed to talk.');
      assert.equal(mapped.recovery, 'open_settings');
      assert.equal(mapped.recoverable, true);
    });

    it('maps speech engine unavailability to friendly retry guidance', () => {
      const mapped = mapInternalErrorToUserFacing('ENGINE_UNAVAILABLE', 'Android SpeechRecognizer service is unavailable');
      assert.equal(mapped.message, 'Speech recognition is unavailable right now.');
      assert.equal(mapped.recovery, 'retry');
      assert.equal(mapped.recoverable, true);
    });

    it('maps network connection errors', () => {
      const mapped = mapInternalErrorToUserFacing('NETWORK_ERROR', 'Network connection timeout during request');
      assert.equal(mapped.message, "I couldn't connect. Check your connection.");
      assert.equal(mapped.recovery, 'retry');
      assert.equal(mapped.recoverable, true);
    });

    it('maps silence / no-match to listening retry without alarming user', () => {
      const mapped = mapInternalErrorToUserFacing('ERROR_NO_MATCH', 'No speech recognized before timeout');
      assert.equal(mapped.message, "I didn't hear anything. Try again.");
      assert.equal(mapped.recovery, 'return_to_listening');
      assert.equal(mapped.recoverable, true);
    });

    it('transitions to error state and supports RETRY', () => {
      const state: VoiceState = {
        status: 'listening',
        sessionId: 'session-100',
        transcript: '',
        isFinal: false,
      };

      const errorState = voiceReducer(state, {
        type: 'ERROR',
        code: 'NETWORK_TIMEOUT',
        message: "I couldn't connect. Check your connection.",
        recoverable: true,
      });

      assert.equal(errorState.status, 'error');
      if (errorState.status === 'error') {
        assert.equal(errorState.sessionId, 'session-100');
        assert.equal(errorState.recoverable, true);
        assert.equal(errorState.message, "I couldn't connect. Check your connection.");
      }

      // RETRY transitions back to listening when recoverable
      const retried = voiceReducer(errorState, { type: 'RETRY' });
      assert.equal(retried.status, 'listening');
      if (retried.status === 'listening') {
        assert.equal(retried.sessionId, 'session-100');
      }
    });

    it('transitions non-recoverable error to idle on RETRY', () => {
      const unrecoverableError: VoiceState = {
        status: 'error',
        code: 'FATAL',
        message: 'Fatal hardware failure',
        recoverable: false,
      };

      const retried = voiceReducer(unrecoverableError, { type: 'RETRY' });
      assert.equal(retried.status, 'idle');
    });
  });

  describe('4. VoiceSessionController & Zustand Store Integration', () => {
    it('manages state deterministically through single controller dispatch', () => {
      const controller = VoiceSessionController.getInstance();

      // Reset
      controller.dispatch({ type: 'END_SESSION' });
      assert.equal(controller.getState().status, 'idle');

      // Start
      controller.dispatch({ type: 'START_SESSION', sessionId: 'sess-test-1' });
      assert.equal(controller.getState().status, 'listening');

      // Transcript
      controller.handlePartialTranscript('Hello world');
      assert.equal(controller.getState().status, 'listening');
      if (controller.getState().status === 'listening') {
        assert.equal((controller.getState() as any).transcript, 'Hello world');
      }

      // Check Zustand store sync
      const storeState = useVoiceSessionStore.getState();
      assert.equal(storeState.voiceState.status, 'listening');
      assert.equal(storeState.status, 'LISTENING');
      assert.equal(storeState.streamingResponse, 'Hello world');

      // End
      controller.dispatch({ type: 'END_SESSION' });
      assert.equal(controller.getState().status, 'idle');
      assert.equal(useVoiceSessionStore.getState().voiceState.status, 'idle');
      assert.equal(useVoiceSessionStore.getState().status, 'IDLE');
    });
  });
});
