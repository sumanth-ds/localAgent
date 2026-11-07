import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { VoiceSessionBridge } from '../src/engine/voice/VoiceSessionBridge';

describe('Native Voice Core - 8-State Architecture & Interruption Specification', () => {

  type StateName = 'IDLE' | 'STARTING' | 'LISTENING' | 'THINKING' | 'SPEAKING' | 'INTERRUPTED' | 'STOPPING' | 'ERROR';

  interface StateMachineState {
    name: StateName;
    sessionId?: string;
    generationId?: number;
    transcript?: string;
    responseText?: string;
  }

  type StateEvent =
    | { type: 'START_VOICE_SESSION'; sessionId: string }
    | { type: 'AUDIO_READY' }
    | { type: 'INITIALIZATION_FAILURE'; error: string }
    | { type: 'FINAL_TRANSCRIPT'; text: string; generationId: number }
    | { type: 'RESPONSE_AVAILABLE'; responseText: string }
    | { type: 'RESPONSE_COMPLETED' }
    | { type: 'USER_STARTS_SPEAKING' }
    | { type: 'CANCELLATION_COMPLETED' }
    | { type: 'NEW_TRANSCRIPT_READY'; text: string; generationId: number }
    | { type: 'MODEL_FAILURE'; error: string }
    | { type: 'PLAYBACK_FAILURE'; error: string }
    | { type: 'STOP_REQUESTED' }
    | { type: 'RESOURCES_RELEASED' }
    | { type: 'STOP_SESSION' }
    | { type: 'RECOVERY_SUCCESSFUL' };

  function transition(current: StateMachineState, event: StateEvent): StateMachineState {
    switch (current.name) {
      case 'IDLE':
        if (event.type === 'START_VOICE_SESSION') {
          return { name: 'STARTING', sessionId: event.sessionId, generationId: 100 };
        }
        return current;

      case 'STARTING':
        if (event.type === 'AUDIO_READY') {
          return { name: 'LISTENING', sessionId: current.sessionId, generationId: current.generationId };
        }
        if (event.type === 'INITIALIZATION_FAILURE') {
          return { name: 'ERROR', sessionId: current.sessionId };
        }
        return current;

      case 'LISTENING':
        if (event.type === 'FINAL_TRANSCRIPT') {
          return {
            name: 'THINKING',
            sessionId: current.sessionId,
            transcript: event.text,
            generationId: event.generationId,
          };
        }
        if (event.type === 'STOP_SESSION') {
          return { name: 'IDLE' };
        }
        if (event.type === 'STOP_REQUESTED') {
          return { name: 'STOPPING', sessionId: current.sessionId };
        }
        return current;

      case 'THINKING':
        if (event.type === 'RESPONSE_AVAILABLE') {
          return {
            name: 'SPEAKING',
            sessionId: current.sessionId,
            generationId: current.generationId,
            responseText: event.responseText,
          };
        }
        if (event.type === 'USER_STARTS_SPEAKING') {
          return {
            name: 'INTERRUPTED',
            sessionId: current.sessionId,
            generationId: current.generationId,
          };
        }
        if (event.type === 'MODEL_FAILURE') {
          return { name: 'ERROR', sessionId: current.sessionId };
        }
        if (event.type === 'STOP_REQUESTED') {
          return { name: 'STOPPING', sessionId: current.sessionId };
        }
        return current;

      case 'SPEAKING':
        if (event.type === 'RESPONSE_COMPLETED') {
          return { name: 'LISTENING', sessionId: current.sessionId, generationId: current.generationId };
        }
        if (event.type === 'USER_STARTS_SPEAKING') {
          return {
            name: 'INTERRUPTED',
            sessionId: current.sessionId,
            generationId: current.generationId,
          };
        }
        if (event.type === 'PLAYBACK_FAILURE') {
          return { name: 'ERROR', sessionId: current.sessionId };
        }
        if (event.type === 'STOP_REQUESTED') {
          return { name: 'STOPPING', sessionId: current.sessionId };
        }
        return current;

      case 'INTERRUPTED':
        if (event.type === 'CANCELLATION_COMPLETED') {
          return { name: 'LISTENING', sessionId: current.sessionId, generationId: (current.generationId ?? 100) + 1 };
        }
        if (event.type === 'NEW_TRANSCRIPT_READY') {
          return {
            name: 'THINKING',
            sessionId: current.sessionId,
            transcript: event.text,
            generationId: event.generationId,
          };
        }
        return current;

      case 'STOPPING':
        if (event.type === 'RESOURCES_RELEASED' || event.type === 'STOP_SESSION') {
          return { name: 'IDLE' };
        }
        return current;

      case 'ERROR':
        if (event.type === 'RECOVERY_SUCCESSFUL') {
          return { name: 'LISTENING', sessionId: current.sessionId };
        }
        if (event.type === 'STOP_SESSION') {
          return { name: 'IDLE' };
        }
        return current;
    }
  }

  describe('1. Standard Conversational Loop', () => {
    it('progresses through IDLE -> STARTING -> LISTENING -> THINKING -> SPEAKING -> LISTENING', () => {
      let state: StateMachineState = { name: 'IDLE' };

      state = transition(state, { type: 'START_VOICE_SESSION', sessionId: 'sess-1' });
      assert.equal(state.name, 'STARTING');

      state = transition(state, { type: 'AUDIO_READY' });
      assert.equal(state.name, 'LISTENING');

      state = transition(state, { type: 'FINAL_TRANSCRIPT', text: 'Hello Kyvanta', generationId: 100 });
      assert.equal(state.name, 'THINKING');
      assert.equal(state.transcript, 'Hello Kyvanta');
      assert.equal(state.generationId, 100);

      state = transition(state, { type: 'RESPONSE_AVAILABLE', responseText: 'Hello! How can I assist?' });
      assert.equal(state.name, 'SPEAKING');
      assert.equal(state.responseText, 'Hello! How can I assist?');

      state = transition(state, { type: 'RESPONSE_COMPLETED' });
      assert.equal(state.name, 'LISTENING');
    });
  });

  describe('2. Barge-in Interruption Transitions', () => {
    it('handles barge-in while SPEAKING: SPEAKING -> INTERRUPTED -> LISTENING with incremented generationId', () => {
      let state: StateMachineState = {
        name: 'SPEAKING',
        sessionId: 'sess-1',
        generationId: 100,
        responseText: 'A neural network is...',
      };

      state = transition(state, { type: 'USER_STARTS_SPEAKING' });
      assert.equal(state.name, 'INTERRUPTED');
      assert.equal(state.generationId, 100);

      state = transition(state, { type: 'CANCELLATION_COMPLETED' });
      assert.equal(state.name, 'LISTENING');
      assert.equal(state.generationId, 101);
    });

    it('handles barge-in while THINKING: THINKING -> INTERRUPTED -> LISTENING', () => {
      let state: StateMachineState = {
        name: 'THINKING',
        sessionId: 'sess-1',
        generationId: 100,
        transcript: 'Long query',
      };

      state = transition(state, { type: 'USER_STARTS_SPEAKING' });
      assert.equal(state.name, 'INTERRUPTED');

      state = transition(state, { type: 'CANCELLATION_COMPLETED' });
      assert.equal(state.name, 'LISTENING');
    });

    it('transitions directly INTERRUPTED -> THINKING when new transcript is immediately available', () => {
      let state: StateMachineState = {
        name: 'INTERRUPTED',
        sessionId: 'sess-1',
        generationId: 100,
      };

      state = transition(state, {
        type: 'NEW_TRANSCRIPT_READY',
        text: 'Stop and explain with an example',
        generationId: 101,
      });
      assert.equal(state.name, 'THINKING');
      assert.equal(state.transcript, 'Stop and explain with an example');
      assert.equal(state.generationId, 101);
    });
  });

  describe('3. Lifecycle Termination and Failure Handling', () => {
    it('handles initialization failure: STARTING -> ERROR -> IDLE', () => {
      let state: StateMachineState = { name: 'STARTING', sessionId: 'sess-err' };
      state = transition(state, { type: 'INITIALIZATION_FAILURE', error: 'Mic unavailable' });
      assert.equal(state.name, 'ERROR');

      state = transition(state, { type: 'STOP_SESSION' });
      assert.equal(state.name, 'IDLE');
    });

    it('handles error recovery: ERROR -> RECOVERY_SUCCESSFUL -> LISTENING', () => {
      let state: StateMachineState = { name: 'ERROR', sessionId: 'sess-rec' };
      state = transition(state, { type: 'RECOVERY_SUCCESSFUL' });
      assert.equal(state.name, 'LISTENING');
    });

    it('handles graceful shutdown: SPEAKING -> STOPPING -> IDLE', () => {
      let state: StateMachineState = { name: 'SPEAKING', sessionId: 'sess-stop', generationId: 100 };
      state = transition(state, { type: 'STOP_REQUESTED' });
      assert.equal(state.name, 'STOPPING');

      state = transition(state, { type: 'RESOURCES_RELEASED' });
      assert.equal(state.name, 'IDLE');
    });
  });

  describe('4. VoiceSessionBridge Integration', () => {
    it('supports native session management and interruption via bridge', async () => {
      const bridge = VoiceSessionBridge.getInstance();
      const sessionId = await bridge.startNativeSession(true, 'IN_APP_MIC');
      assert.ok(sessionId !== null);

      const interrupted = await bridge.interrupt();
      assert.equal(interrupted, true);

      const stopped = await bridge.stopNativeSession('Test finished');
      assert.equal(stopped, true);
    });
  });

  describe('5. Phrase-Level Sentence Chunker (Phase 4 Local TTS)', () => {
    it('slices streaming token outputs at punctuation boundaries for responsive TTS', () => {
      const tokens = ['A ', 'neural ', 'network ', 'is ', 'a ', 'model. ', 'It ', 'learns ', 'patterns ', 'from ', 'data.'];
      const punctuationRegex = /(?<=[.!?,;:\n])\s+/;
      const chunks: string[] = [];
      let buffer = '';

      for (const token of tokens) {
        buffer += token;
        const splits = buffer.split(punctuationRegex);
        if (splits.length > 1) {
          for (let i = 0; i < splits.length - 1; i++) {
            const chunk = splits[i].trim();
            if (chunk.length > 0) chunks.push(chunk);
          }
          buffer = splits[splits.length - 1];
        }
      }
      if (buffer.trim().length > 0) {
        chunks.push(buffer.trim());
      }

      assert.equal(chunks.length, 2);
      assert.equal(chunks[0], 'A neural network is a model.');
      assert.equal(chunks[1], 'It learns patterns from data.');
    });
  });

  describe('6. Generation ID Isolation & Cancellation Safety', () => {
    it('rejects stale audio chunks when generation ID is incremented', () => {
      let activeGen = 100;
      const enqueuedChunks: { gen: number; data: string }[] = [];

      function enqueueChunk(chunkGen: number, data: string): boolean {
        if (chunkGen !== activeGen) {
          return false; // Stale chunk discarded
        }
        enqueuedChunks.push({ gen: chunkGen, data });
        return true;
      }

      // Valid chunks for generation 100
      assert.equal(enqueueChunk(100, 'chunk-1'), true);
      assert.equal(enqueueChunk(100, 'chunk-2'), true);

      // Barge-in occurs -> active generation increments to 101
      activeGen = 101;

      // Late-arriving chunk from old generation 100 is rejected
      assert.equal(enqueueChunk(100, 'chunk-3-late'), false);

      // New generation chunks are accepted
      assert.equal(enqueueChunk(101, 'chunk-new-1'), true);

      assert.equal(enqueuedChunks.length, 3);
      assert.deepEqual(enqueuedChunks.map(c => c.data), ['chunk-1', 'chunk-2', 'chunk-new-1']);
    });
  });

  describe('7. Device Capability & Model Profile Recommendation', () => {
    function recommendTier(totalMemMb: number): 'LOW_MEMORY' | 'MID_RANGE' | 'HIGH_PERF' {
      if (totalMemMb < 4000) return 'LOW_MEMORY';
      if (totalMemMb < 8000) return 'MID_RANGE';
      return 'HIGH_PERF';
    }

    it('assigns low-memory devices to small quantized profiles', () => {
      assert.equal(recommendTier(3072), 'LOW_MEMORY');
    });

    it('assigns mid-range devices to medium profiles', () => {
      assert.equal(recommendTier(6144), 'MID_RANGE');
    });

    it('assigns high-memory devices to high-performance profiles', () => {
      assert.equal(recommendTier(12288), 'HIGH_PERF');
    });
  });
});
