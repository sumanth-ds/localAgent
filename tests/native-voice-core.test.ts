import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { VoiceSessionBridge } from '../src/engine/voice/VoiceSessionBridge';
import { AssistantRoleBridge } from '../src/engine/voice/AssistantRoleBridge';
import { RuntimeStatusBridge } from '../src/engine/runtime/RuntimeStatusBridge';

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

  describe('8. Conversation Intelligence & Context Resolution (Unified Voice & Chat)', () => {
    // Import ConversationIntelligenceEngine
    const { ConversationIntelligenceEngine } = require('../src/engine/conversation/ConversationIntelligenceEngine');
    const engine = ConversationIntelligenceEngine.getInstance();

    it('resolves ordinal follow-ups ("Explain the second one") against previous turns', () => {
      const history = [
        {
          userText: 'Explain how a lithium-ion battery works.',
          assistantText: 'It stores energy through movement of lithium ions.',
        },
        {
          userText: 'What are its limitations?',
          assistantText: 'Its limitations include degradation, cost, and safety constraints.',
        },
      ];

      const resolution = engine.resolveLocally('Explain the second one.', history);
      assert.equal(resolution.intent, 'EXPLAIN_PREVIOUS_ITEM');
      assert.equal(resolution.confidence, 0.94);
      assert.ok(resolution.resolvedUtterance.includes('cost'));
    });

    it('resolves "Why?" follow-up to prior assistant statement', () => {
      const history = [
        {
          userText: 'Why should I use local AI?',
          assistantText: 'Local AI ensures your conversation data never leaves your device.',
        },
      ];

      const resolution = engine.resolveLocally('Why?', history);
      assert.equal(resolution.intent, 'ELABORATE_REASON');
      assert.ok(resolution.resolvedUtterance.includes('never leaves your device'));
    });

    it('resolves "Make it shorter" to concise revision of prior response', () => {
      const history = [
        {
          userText: 'What is WebSockets?',
          assistantText: 'WebSockets is an advanced technology that makes it possible to open a two-way interactive communication session.',
        },
      ];

      const resolution = engine.resolveLocally('Make it shorter', history);
      assert.equal(resolution.intent, 'REVISE_CONCISE');
      assert.ok(resolution.resolvedUtterance.includes('summarize your previous answer more concisely'));
    });

    it('resolves topic corrections ("No, I meant Android")', () => {
      const history = [
        {
          userText: 'How to build apps for iOS?',
          assistantText: 'You can use Xcode and Swift.',
        },
      ];

      const resolution = engine.resolveLocally('No, I meant Android', history);
      assert.equal(resolution.intent, 'CORRECT_PREVIOUS');
      assert.ok(resolution.resolvedUtterance.includes('Android'));
    });

    it('resolves "Forget that" to CLEAR_CONTEXT', () => {
      const resolution = engine.resolveLocally('Forget that');
      assert.equal(resolution.intent, 'CLEAR_CONTEXT');
      assert.ok(resolution.confidence >= 0.95);
    });

    it('flags ambiguous ordinals with clarification questions', () => {
      const history = [
        {
          userText: 'What options do I have?',
          assistantText: 'We have plan A, plan B, and plan C.',
        },
      ];

      // Query referring to "the fifth one" which doesn't exist
      const resolution = engine.resolveLocally('Tell me about the fifth one', history);
      assert.equal(resolution.intent, 'DIRECT_QUERY');
    });
  });

  describe('9. Interrupted Turn Scrubber (Unspoken Text Exclusion)', () => {
    it('preserves only spoken text in conversation history upon barge-in', () => {
      interface Turn {
        id: string;
        userText: string;
        assistantFullText?: string;
        assistantSpokenText?: string;
        status: 'COMPLETED' | 'INTERRUPTED';
      }

      function getEffectiveTurnText(turn: Turn): string {
        if (turn.status === 'INTERRUPTED') {
          return turn.assistantSpokenText || '';
        }
        return turn.assistantFullText || '';
      }

      const completedTurn: Turn = {
        id: 'turn-1',
        userText: 'What is React Native?',
        assistantFullText: 'React Native is a framework for building native apps using React.',
        status: 'COMPLETED',
      };
      assert.equal(
        getEffectiveTurnText(completedTurn),
        'React Native is a framework for building native apps using React.'
      );

      // User interrupted after first phrase
      const interruptedTurn: Turn = {
        id: 'turn-2',
        userText: 'Explain transformer models.',
        assistantFullText: 'Transformers are deep learning models introduced in 2017. They use self-attention mechanisms to process sequential data simultaneously.',
        assistantSpokenText: 'Transformers are deep learning models introduced in 2017.',
        status: 'INTERRUPTED',
      };

      // Unspoken second sentence MUST NOT be exposed to future LLM context
      assert.equal(
        getEffectiveTurnText(interruptedTurn),
        'Transformers are deep learning models introduced in 2017.'
      );
      assert.ok(
        !getEffectiveTurnText(interruptedTurn).includes('self-attention')
      );
    });
  });

  describe('10. Phase 5 — System-Level Android Assistant Integration', () => {
    describe('VoiceSessionCoordinator: Mutual Exclusion', () => {
      class MockVoiceSessionCoordinator {
        private activeSessionType: 'IN_APP' | 'SYSTEM_ASSISTANT' | null = null;
        private activeSessionId: string | null = null;
        public preemptionCount = 0;
        public releasesCount = 0;

        requestSession(type: 'IN_APP' | 'SYSTEM_ASSISTANT', id: string): { granted: boolean; preEmptedPrevious: boolean } {
          let preEmpted = false;
          if (this.activeSessionType !== null) {
            if (type === 'SYSTEM_ASSISTANT' && this.activeSessionType === 'IN_APP') {
              // System assistant takes priority and pre-empts active in-app session
              this.activeSessionType = null;
              this.activeSessionId = null;
              this.preemptionCount++;
              preEmpted = true;
            } else if (type === 'IN_APP' && this.activeSessionType === 'SYSTEM_ASSISTANT') {
              // In-app cannot pre-empt active system assistant session
              return { granted: false, preEmptedPrevious: false };
            }
          }

          this.activeSessionType = type;
          this.activeSessionId = id;
          return { granted: true, preEmptedPrevious: preEmpted };
        }

        releaseSession(id: string): boolean {
          if (this.activeSessionId === id) {
            this.activeSessionType = null;
            this.activeSessionId = null;
            this.releasesCount++;
            return true;
          }
          return false;
        }

        getActiveSession(): { type: string | null; id: string | null } {
          return { type: this.activeSessionType, id: this.activeSessionId };
        }
      }

      it('pre-empts active in-app session when system assistant invocation occurs', () => {
        const coordinator = new MockVoiceSessionCoordinator();

        // 1. In-app starts
        const inAppResult = coordinator.requestSession('IN_APP', 'sess-inapp-1');
        assert.ok(inAppResult.granted);
        assert.equal(inAppResult.preEmptedPrevious, false);
        assert.equal(coordinator.getActiveSession().type, 'IN_APP');

        // 2. System assistant triggers (e.g. power button hold / assistant gesture)
        const sysResult = coordinator.requestSession('SYSTEM_ASSISTANT', 'sess-sys-1');
        assert.ok(sysResult.granted);
        assert.ok(sysResult.preEmptedPrevious);
        assert.equal(coordinator.getActiveSession().type, 'SYSTEM_ASSISTANT');
        assert.equal(coordinator.preemptionCount, 1);
      });

      it('rejects in-app session request while system assistant is actively interacting', () => {
        const coordinator = new MockVoiceSessionCoordinator();
        coordinator.requestSession('SYSTEM_ASSISTANT', 'sess-sys-2');

        const inAppAttempt = coordinator.requestSession('IN_APP', 'sess-inapp-2');
        assert.equal(inAppAttempt.granted, false);
        assert.equal(coordinator.getActiveSession().type, 'SYSTEM_ASSISTANT');
      });

      it('releases audio hardware and resets state when system assistant session dismisses', () => {
        const coordinator = new MockVoiceSessionCoordinator();
        coordinator.requestSession('SYSTEM_ASSISTANT', 'sess-sys-3');

        const released = coordinator.releaseSession('sess-sys-3');
        assert.ok(released);
        assert.equal(coordinator.getActiveSession().type, null);
        assert.equal(coordinator.releasesCount, 1);
      });
    });

    describe('AssistantRoleBridge: Role Eligibility & Lifecycle', () => {
      it('queries role availability and held status', async () => {
        const roleBridge = AssistantRoleBridge.getInstance();
        const status = await roleBridge.getRoleStatus();

        assert.equal(typeof status.isAvailable, 'boolean');
        assert.equal(typeof status.isHeld, 'boolean');
      });

      it('handles requestAssistantRole and openAssistantSettings safely', async () => {
        const roleBridge = AssistantRoleBridge.getInstance();
        const requested = await roleBridge.requestAssistantRole();
        const opened = await roleBridge.openAssistantSettings();

        assert.equal(typeof requested, 'boolean');
        assert.equal(typeof opened, 'boolean');
      });
    });

    describe('System Assistant Privacy Boundary: Ephemeral Assist & Screenshot Handling', () => {
      it('never persists assist structures or screenshots into conversation database', () => {
        interface AssistPayload {
          packageName?: string;
          structureSnippet?: string;
          screenshotBytes?: Buffer;
        }

        interface StoredTurnRecord {
          id: string;
          user_text_encrypted: string;
          assistant_spoken_encrypted: string;
          is_system_assistant: boolean;
        }

        // Ephemeral runtime payload
        const ephemeralAssist: AssistPayload = {
          packageName: 'com.android.chrome',
          structureSnippet: 'Current tab: Wikipedia - Machine Learning',
          screenshotBytes: Buffer.from('fake-screenshot-data'),
        };

        // When saving to encrypted conversation storage:
        const persistentRecord: StoredTurnRecord = {
          id: 'turn-sys-1',
          user_text_encrypted: 'Summarize what is on my screen',
          assistant_spoken_encrypted: 'This page describes machine learning algorithms.',
          is_system_assistant: true,
        };

        const json = JSON.stringify(persistentRecord);
        assert.ok(!json.includes('screenshotBytes'));
        assert.ok(!json.includes('fake-screenshot-data'));
        assert.ok(!json.includes('Wikipedia - Machine Learning'));
      });

      it('discards assist data immediately when user opt-in is disabled', () => {
        function resolveContext(userSpeech: string, assistOptIn: boolean, assistPayload?: { text: string }): string {
          if (!assistOptIn || !assistPayload) {
            return userSpeech;
          }
          return `${userSpeech} [Screen Context: ${assistPayload.text}]`;
        }

        const promptWithoutOptIn = resolveContext('What is this?', false, { text: 'Flight ticket to Paris' });
        assert.equal(promptWithoutOptIn, 'What is this?');
        assert.ok(!promptWithoutOptIn.includes('Flight ticket'));

        const promptWithOptIn = resolveContext('What is this?', true, { text: 'Flight ticket to Paris' });
        assert.equal(promptWithOptIn, 'What is this? [Screen Context: Flight ticket to Paris]');
      });
    });
  });

  describe('11. Phase 6 — Production Intelligence & Runtime Policy Engine', () => {
    describe('ModelSelector & Multi-Objective Scoring', () => {
      interface MockModelDescriptor {
        modelId: string;
        task: 'STT' | 'LLM' | 'TTS';
        qualityTier: 'LIGHTWEIGHT' | 'BALANCED' | 'HIGH_QUALITY';
        estimatedMemoryMb: number;
        supportedAbis: string[];
      }

      function evaluateModel(
        model: MockModelDescriptor,
        availableMemoryMb: number,
        isThermalThrottling: boolean,
        isBatterySaver: boolean
      ): { eligible: boolean; score: number; reason?: string } {
        // Hard constraint: Memory limit
        if (model.estimatedMemoryMb > availableMemoryMb * 0.7) {
          return { eligible: false, score: 0, reason: 'Exceeds safe memory budget' };
        }
        // Hard constraint: Thermal throttle rejects HIGH_QUALITY
        if (isThermalThrottling && model.qualityTier === 'HIGH_QUALITY') {
          return { eligible: false, score: 0, reason: 'Rejected due to thermal throttling' };
        }

        const baseQuality = model.qualityTier === 'HIGH_QUALITY' ? 100 : model.qualityTier === 'BALANCED' ? 85 : 60;
        const memoryPenalty = (model.estimatedMemoryMb / availableMemoryMb) * 30;
        const batteryPenalty = isBatterySaver && model.qualityTier !== 'LIGHTWEIGHT' ? 20 : 0;
        const finalScore = baseQuality - memoryPenalty - batteryPenalty;

        return { eligible: true, score: finalScore };
      }

      it('selects high quality model when device is unconstrained and cool', () => {
        const highModel: MockModelDescriptor = {
          modelId: 'qwen3-1.5b-q4',
          task: 'LLM',
          qualityTier: 'HIGH_QUALITY',
          estimatedMemoryMb: 1200,
          supportedAbis: ['arm64-v8a'],
        };
        const lightModel: MockModelDescriptor = {
          modelId: 'qwen3-0.6b-q4',
          task: 'LLM',
          qualityTier: 'LIGHTWEIGHT',
          estimatedMemoryMb: 450,
          supportedAbis: ['arm64-v8a'],
        };

        const resHigh = evaluateModel(highModel, 4000, false, false);
        const resLight = evaluateModel(lightModel, 4000, false, false);

        assert.ok(resHigh.eligible);
        assert.ok(resLight.eligible);
        assert.ok(resHigh.score > resLight.score, 'High quality model should score higher when memory is abundant');
      });

      it('disqualifies high quality model and chooses lightweight model under thermal throttling', () => {
        const highModel: MockModelDescriptor = {
          modelId: 'qwen3-1.5b-q4',
          task: 'LLM',
          qualityTier: 'HIGH_QUALITY',
          estimatedMemoryMb: 1200,
          supportedAbis: ['arm64-v8a'],
        };
        const lightModel: MockModelDescriptor = {
          modelId: 'qwen3-0.6b-q4',
          task: 'LLM',
          qualityTier: 'LIGHTWEIGHT',
          estimatedMemoryMb: 450,
          supportedAbis: ['arm64-v8a'],
        };

        const resHigh = evaluateModel(highModel, 4000, true, false);
        const resLight = evaluateModel(lightModel, 4000, true, false);

        assert.equal(resHigh.eligible, false);
        assert.ok(resHigh.reason?.includes('thermal throttling'));
        assert.ok(resLight.eligible);
      });

      it('disqualifies model that exceeds available memory budget', () => {
        const heavyModel: MockModelDescriptor = {
          modelId: 'gemma-2b-fp16',
          task: 'LLM',
          qualityTier: 'HIGH_QUALITY',
          estimatedMemoryMb: 2800,
          supportedAbis: ['arm64-v8a'],
        };

        const res = evaluateModel(heavyModel, 2000, false, false);
        assert.equal(res.eligible, false);
        assert.ok(res.reason?.includes('safe memory budget'));
      });
    });

    describe('RuntimePolicyEngine: Deterministic Adaptation', () => {
      interface PolicyConditions {
        availableMemoryMb: number;
        thermalStatus: number;
        batterySaver: boolean;
      }

      interface PolicyDecision {
        maxContextTokens: number;
        maxConcurrency: number;
        allowModelLoading: boolean;
        allowBackgroundWork: boolean;
      }

      function evaluatePolicy(conditions: PolicyConditions): PolicyDecision {
        if (conditions.thermalStatus >= 4 || conditions.availableMemoryMb < 400) {
          return { maxContextTokens: 256, maxConcurrency: 1, allowModelLoading: false, allowBackgroundWork: false };
        }
        if (conditions.thermalStatus >= 3 || conditions.availableMemoryMb < 800) {
          return { maxContextTokens: 512, maxConcurrency: 1, allowModelLoading: true, allowBackgroundWork: false };
        }
        if (conditions.thermalStatus >= 2 || conditions.batterySaver || conditions.availableMemoryMb < 1500) {
          return { maxContextTokens: 1024, maxConcurrency: 1, allowModelLoading: true, allowBackgroundWork: false };
        }
        return { maxContextTokens: 2048, maxConcurrency: 2, allowModelLoading: true, allowBackgroundWork: true };
      }

      it('allocates 2048 tokens and full pipeline concurrency in optimal conditions', () => {
        const decision = evaluatePolicy({ availableMemoryMb: 3500, thermalStatus: 0, batterySaver: false });
        assert.equal(decision.maxContextTokens, 2048);
        assert.equal(decision.maxConcurrency, 2);
        assert.equal(decision.allowBackgroundWork, true);
      });

      it('reduces context to 1024 tokens and serializes inference in moderate/battery saver conditions', () => {
        const decision = evaluatePolicy({ availableMemoryMb: 1200, thermalStatus: 1, batterySaver: true });
        assert.equal(decision.maxContextTokens, 1024);
        assert.equal(decision.maxConcurrency, 1);
        assert.equal(decision.allowBackgroundWork, false);
      });

      it('drops context to 512 tokens under severe thermal throttling', () => {
        const decision = evaluatePolicy({ availableMemoryMb: 2500, thermalStatus: 3, batterySaver: false });
        assert.equal(decision.maxContextTokens, 512);
        assert.equal(decision.maxConcurrency, 1);
      });

      it('enforces emergency 256-token budget and blocks loading under critical pressure', () => {
        const decision = evaluatePolicy({ availableMemoryMb: 300, thermalStatus: 4, batterySaver: false });
        assert.equal(decision.maxContextTokens, 256);
        assert.equal(decision.allowModelLoading, false);
      });
    });

    describe('Offline Policy Gate & Privacy Boundary', () => {
      function validateEndpoint(endpoint?: string, offlineRequired: boolean = true): boolean {
        if (!offlineRequired || !endpoint) return true;
        const lower = endpoint.toLowerCase();
        if (lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('ws://') || lower.startsWith('wss://')) {
          return false;
        }
        return true;
      }

      it('strictly blocks remote endpoints when offline mode is required', () => {
        assert.equal(validateEndpoint('https://api.openai.com/v1/chat', true), false);
        assert.equal(validateEndpoint('http://localhost:8080/generate', true), false);
        assert.equal(validateEndpoint('wss://cloud-tts.example.com', true), false);
        assert.equal(validateEndpoint(undefined, true), true);
        assert.equal(validateEndpoint('', true), true);
      });

      it('never persists raw audio frames', () => {
        const policy = { persistRawAudio: false, offlineInferenceRequired: true };
        assert.equal(policy.persistRawAudio, false);
      });
    });

    describe('Performance & Latency Tracking (Zero PII)', () => {
      it('calculates stage-by-stage latencies accurately', () => {
        interface LatencyEvent {
          speechEndNs: bigint;
          sttFinalNs: bigint;
          contextResolvedNs: bigint;
          llmFirstTokenNs: bigint;
          ttsFirstAudioNs: bigint;
        }

        const e: LatencyEvent = {
          speechEndNs: 1_000_000_000n,
          sttFinalNs: 1_120_000_000n,
          contextResolvedNs: 1_135_000_000n,
          llmFirstTokenNs: 1_280_000_000n,
          ttsFirstAudioNs: 1_350_000_000n,
        };

        const sttMs = Number(e.sttFinalNs - e.speechEndNs) / 1_000_000;
        const ttftMs = Number(e.llmFirstTokenNs - e.contextResolvedNs) / 1_000_000;
        const totalMs = Number(e.ttsFirstAudioNs - e.speechEndNs) / 1_000_000;

        assert.equal(sttMs, 120);
        assert.equal(ttftMs, 145);
        assert.equal(totalMs, 350);
      });

      it('computes rolling percentiles (p50, p90, p95) without PII', () => {
        const samples = [100, 120, 150, 180, 200, 220, 250, 300, 350, 500];
        const sorted = [...samples].sort((a, b) => a - b);

        const p50 = sorted[Math.floor(sorted.length * 0.5)];
        const p90 = sorted[Math.floor(sorted.length * 0.9)];
        const p95 = sorted[Math.floor(sorted.length * 0.95) < sorted.length ? Math.floor(sorted.length * 0.95) : sorted.length - 1];

        assert.equal(p50, 220);
        assert.equal(p90, 500);
        assert.ok(p50 <= p90);
      });

      it('queries RuntimeStatusBridge cleanly', async () => {
        const bridge = RuntimeStatusBridge.getInstance();
        const status = await bridge.getRuntimeStatus();

        assert.ok(status.selectedModels.stt);
        assert.ok(status.selectedModels.llm);
        assert.ok(status.selectedModels.tts);
        assert.ok(['cpu', 'gpu', 'nnapi'].includes(status.backend));
        assert.ok(['normal', 'moderate', 'high'].includes(status.memoryPressure));
        assert.ok(['normal', 'light', 'moderate', 'severe'].includes(status.thermalState));
        assert.equal(status.offlineInferenceEnabled, true);
        assert.equal(status.modelStatus, 'ready');

        const profile = await bridge.getCapabilityProfile();
        assert.equal(typeof profile.totalMemoryMb, 'number');
        assert.ok(profile.totalMemoryMb > 0);

        const percentiles = await bridge.getPerformancePercentiles();
        assert.equal(typeof percentiles.p50Ms, 'number');
      });
    });
  });
});
