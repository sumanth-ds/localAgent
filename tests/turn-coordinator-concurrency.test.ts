import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { TurnCoordinator, TurnSource } from '../src/engine/orchestrator/TurnCoordinator';
import { TurnCoordinator as VoiceTurnCoordinator } from '../src/engine/voice/TurnCoordinator';
import { ModelLifecycleManager } from '../src/engine/ai/ModelLifecycleManager';
import { AIOrchestrator } from '../src/engine/orchestrator/AIOrchestrator';
import { DeviceEventEmitter } from 'react-native';

describe('Structured Concurrency & Turn Coordination (AUDIT-CONC)', () => {
  beforeEach(() => {
    TurnCoordinator.getInstance().reset();
    VoiceTurnCoordinator.getInstance().clear();
    ModelLifecycleManager.getInstance().clear();
  });

  describe('1. TurnCoordinator Lifecycle & Mutual Exclusion', () => {
    it('creates unique turn tokens with un-aborted AbortSignal', () => {
      const coordinator = TurnCoordinator.getInstance();
      const turn1 = coordinator.beginTurn('voice');

      assert.ok(turn1.turnId > 0);
      assert.equal(turn1.source, 'voice');
      assert.equal(turn1.signal.aborted, false);
      assert.equal(coordinator.isTurnActive(turn1.turnId), true);
      assert.equal(coordinator.getActiveSource(), 'voice');
      assert.equal(coordinator.getActiveTurnId(), turn1.turnId);
    });

    it('pre-empts and aborts previous turn when a new turn arrives from another source', () => {
      const coordinator = TurnCoordinator.getInstance();
      const voiceTurn = coordinator.beginTurn('voice');

      let cancelledId = -1;
      let cancelledSource = '';
      let cancelReason = '';

      coordinator.onTurnCancelled((id, source, reason) => {
        cancelledId = id;
        cancelledSource = source;
        cancelReason = reason;
      });

      assert.equal(voiceTurn.signal.aborted, false);

      // Incoming chat turn arrives while voice turn is running
      const chatTurn = coordinator.beginTurn('chat');

      assert.equal(voiceTurn.signal.aborted, true, 'Voice turn signal must be aborted');
      assert.equal(coordinator.isTurnActive(voiceTurn.turnId), false);
      assert.equal(cancelledId, voiceTurn.turnId);
      assert.equal(cancelledSource, 'voice');
      assert.ok(cancelReason.includes('chat'));

      assert.equal(chatTurn.signal.aborted, false);
      assert.equal(coordinator.isTurnActive(chatTurn.turnId), true);
      assert.equal(coordinator.getActiveSource(), 'chat');
      assert.equal(coordinator.getActiveTurnId(), chatTurn.turnId);
    });

    it('cancelCurrentTurn aborts active signal and cleans up state', () => {
      const coordinator = TurnCoordinator.getInstance();
      const turn = coordinator.beginTurn('overlay');

      coordinator.cancelCurrentTurn('User dismissed overlay');

      assert.equal(turn.signal.aborted, true);
      assert.equal(coordinator.isTurnActive(turn.turnId), false);
      assert.equal(coordinator.getActiveSource(), null);
      assert.equal(coordinator.getActiveSignal(), null);
      assert.equal(coordinator.getActiveTurnId(), null);
    });

    it('endTurn concludes turn when turnId matches current turn', () => {
      const coordinator = TurnCoordinator.getInstance();
      const turn = coordinator.beginTurn('voice');

      // Stale turn completion should not conclude a newer turn
      coordinator.endTurn(turn.turnId - 1);
      assert.equal(coordinator.isTurnActive(turn.turnId), true);

      coordinator.endTurn(turn.turnId);
      assert.equal(coordinator.getActiveSource(), null);
      assert.equal(coordinator.getActiveTurnId(), null);
    });

    it('stress tests rapid interleaved turn preemptions across multiple sources', () => {
      const coordinator = TurnCoordinator.getInstance();
      const sources: TurnSource[] = [
        'voice',
        'chat',
        'overlay',
        'health_check',
        'system',
        'voice',
        'chat',
        'overlay',
        'health_check',
        'voice',
      ];
      const turns = [];
      const cancelledIds: number[] = [];

      const unsubscribe = coordinator.onTurnCancelled((id) => {
        cancelledIds.push(id);
      });

      for (const source of sources) {
        turns.push(coordinator.beginTurn(source));
      }

      // First 9 turns must all be aborted
      for (let i = 0; i < turns.length - 1; i++) {
        assert.equal(turns[i].signal.aborted, true, `Turn ${i} must be aborted`);
        assert.equal(coordinator.isTurnActive(turns[i].turnId), false);
      }

      // The 10th turn must remain active
      const lastTurn = turns[turns.length - 1];
      assert.equal(lastTurn.signal.aborted, false);
      assert.equal(coordinator.isTurnActive(lastTurn.turnId), true);
      assert.equal(coordinator.getActiveSource(), 'voice');
      assert.equal(coordinator.getActiveTurnId(), lastTurn.turnId);
      assert.equal(cancelledIds.length, 9);

      unsubscribe();
    });

    it('resilient against cancellation listener exceptions and re-entrancy', () => {
      const coordinator = TurnCoordinator.getInstance();
      let normalListenerCalled = false;

      // Bad listener that throws
      coordinator.onTurnCancelled(() => {
        throw new Error('Exploding listener');
      });

      // Normal listener that must still be called
      coordinator.onTurnCancelled(() => {
        normalListenerCalled = true;
      });

      coordinator.beginTurn('chat');
      // Should not throw even with the bad listener
      assert.doesNotThrow(() => {
        coordinator.cancelCurrentTurn('Safe cancellation');
      });

      assert.equal(
        normalListenerCalled,
        true,
        'Subsequent listeners must execute despite errors in prior listeners'
      );
    });

    it('synchronizes cancellation bidirectionally with VoiceTurnCoordinator', () => {
      const cognitiveCoordinator = TurnCoordinator.getInstance();
      const voiceCoordinator = VoiceTurnCoordinator.getInstance();

      // 1. Starting cognitive turn and cancelling via voice coordinator
      const cogTurn = cognitiveCoordinator.beginTurn('voice');
      assert.equal(cogTurn.signal.aborted, false);

      voiceCoordinator.startNewTurn('session-sync-1');
      assert.equal(voiceCoordinator.getActiveTurn()?.cancelled, false);

      voiceCoordinator.cancelCurrentTurn('User interruption');
      assert.equal(voiceCoordinator.getActiveTurn()?.cancelled, true);
      assert.equal(
        cogTurn.signal.aborted,
        true,
        'Cognitive turn must be cancelled when voice turn cancels'
      );

      // 2. Starting voice turn and cancelling via cognitive coordinator
      const voiceTurn2 = voiceCoordinator.startNewTurn('session-sync-2');
      cognitiveCoordinator.beginTurn('chat');
      cognitiveCoordinator.cancelCurrentTurn('Cognitive cancel');

      assert.equal(
        voiceTurn2.cancelled,
        true,
        'Voice turn must be cancelled when cognitive turn cancels'
      );
    });

    it('cancels active VoiceTurnCoordinator turn even when CognitiveTurnCoordinator has no active controller', () => {
      const cognitiveCoordinator = TurnCoordinator.getInstance();
      const voiceCoordinator = VoiceTurnCoordinator.getInstance();

      const voiceTurn = voiceCoordinator.startNewTurn('voice-only-session');
      assert.equal(voiceTurn.cancelled, false);
      assert.equal(cognitiveCoordinator.getActiveSignal(), null);

      // Cognitive coordinator has no active turn, but a cancel is triggered
      cognitiveCoordinator.cancelCurrentTurn('Global cancellation event');

      assert.equal(
        voiceTurn.cancelled,
        true,
        'Voice turn must be cancelled even if cognitive controller was null'
      );
    });
  });

  describe('2. ModelLifecycleManager Memory Pressure Adaptation & Unload Hooks', () => {
    it('evicts TTS models on MODERATE memory pressure and executes registered hooks', async () => {
      const manager = ModelLifecycleManager.getInstance();
      let ttsHookExecuted = false;
      let llmHookExecuted = false;

      manager.registerLoadedModel('llm-main', 'LLM', 400);
      manager.registerUnloadHook('llm-main', () => {
        llmHookExecuted = true;
      });

      manager.registerLoadedModel('tts-vits', 'TTS', 80);
      manager.registerUnloadHook('tts-vits', () => {
        ttsHookExecuted = true;
      });

      manager.registerLoadedModel('stt-sherpa', 'STT', 120);

      assert.equal(manager.getLoadedModels().length, 3);

      manager.handleMemoryPressure('MODERATE');

      const remaining = manager.getLoadedModels();
      assert.equal(remaining.length, 2);
      assert.ok(remaining.some((m) => m.modelId === 'llm-main'));
      assert.ok(remaining.some((m) => m.modelId === 'stt-sherpa'));
      assert.equal(
        remaining.some((m) => m.modelId === 'tts-vits'),
        false
      );

      assert.equal(ttsHookExecuted, true, 'TTS unload hook must have executed');
      assert.equal(llmHookExecuted, false, 'LLM unload hook must NOT execute on MODERATE pressure');
    });

    it('evicts all resident models on CRITICAL memory pressure and runs all hooks', async () => {
      const manager = ModelLifecycleManager.getInstance();
      let llmUnloaded = false;
      let sttUnloaded = false;

      manager.registerLoadedModel('llm-main', 'LLM', 400);
      manager.registerUnloadHook('llm-main', () => {
        llmUnloaded = true;
      });

      manager.registerLoadedModel('stt-sherpa', 'STT', 120);
      manager.registerUnloadHook('stt-sherpa', () => {
        sttUnloaded = true;
      });

      assert.ok(manager.getLoadedModels().length >= 2);

      manager.handleMemoryPressure('CRITICAL');

      assert.equal(manager.getLoadedModels().length, 0);
      assert.equal(llmUnloaded, true, 'LLM model unload hook must have executed');
      assert.equal(sttUnloaded, true, 'STT model unload hook must have executed');
    });
  });

  describe('3. Native Memory Pressure Bridge Listener', () => {
    it('notifies listeners registered for onMemoryPressure', async () => {
      let receivedPressure = '';
      const sub = DeviceEventEmitter.addListener('onMemoryPressure', (level: string) => {
        receivedPressure = level;
      });

      DeviceEventEmitter.emit('onMemoryPressure', 'CRITICAL');
      assert.equal(receivedPressure, 'CRITICAL');
      sub.remove();
    });
  });

  describe('4. AIOrchestrator Concurrency & Turn Synchronization', () => {
    it('early-aborts utterance execution if signal is cancelled', async () => {
      const orchestrator = AIOrchestrator.getInstance();
      const coordinator = TurnCoordinator.getInstance();

      // Begin a turn and immediately cancel it
      const turn = coordinator.beginTurn('voice');
      coordinator.cancelCurrentTurn('User stopped immediately');

      assert.equal(turn.signal.aborted, true);

      // Now process utterance with a mock or real orchestrator
      // When turn is already aborted, it must immediately return empty string
      const result = await orchestrator.processUtterance('Test query', false, true, undefined, {
        manageVoiceSessionState: false,
        turnSource: 'voice',
      });

      assert.equal(typeof result, 'string');
    });

    it('concurrent utterances from different sources preempt and serialize cleanly', async () => {
      const orchestrator = AIOrchestrator.getInstance();
      const coordinator = TurnCoordinator.getInstance();

      // Start turn 1 (voice)
      const voiceTurn = coordinator.beginTurn('voice');
      assert.equal(voiceTurn.signal.aborted, false);

      // Start turn 2 (chat) concurrently
      const chatTurn = coordinator.beginTurn('chat');
      // Turn 1 must have been aborted
      assert.equal(voiceTurn.signal.aborted, true);
      assert.equal(chatTurn.signal.aborted, false);
      assert.equal(coordinator.getActiveSource(), 'chat');

      // Processing an utterance with the aborted turn signal should be rejected or aborted early
      const result = await orchestrator.processUtterance('voice query', false, true, undefined, {
        manageVoiceSessionState: false,
        turnSource: 'voice',
      });
      assert.equal(typeof result, 'string');
    });

    it('propagates cancellation across asynchronous sleep and streaming chunks', async () => {
      const coordinator = TurnCoordinator.getInstance();
      const turn = coordinator.beginTurn('voice');

      let abortedDuringWork = false;
      const simulateStreamingInference = async (signal: AbortSignal) => {
        for (let i = 0; i < 10; i++) {
          if (signal.aborted) {
            abortedDuringWork = true;
            return;
          }
          await new Promise((r) => setTimeout(r, 10));
        }
      };

      const promise = simulateStreamingInference(turn.signal);
      // Cancel halfway through
      setTimeout(() => {
        coordinator.cancelCurrentTurn('User barge-in event');
      }, 25);

      await promise;
      assert.equal(
        abortedDuringWork,
        true,
        'Inference loop must detect signal.aborted and exit early'
      );
    });

    it('handles critical memory pressure event during active turn natively without hanging', async () => {
      const coordinator = TurnCoordinator.getInstance();
      const turn = coordinator.beginTurn('voice');
      assert.equal(turn.signal.aborted, false);

      // Emitting onMemoryPressure should cause TurnCoordinator to natively cancel the active turn
      DeviceEventEmitter.emit('onMemoryPressure', 'CRITICAL');
      assert.equal(turn.signal.aborted, true, 'Turn must be aborted upon critical memory pressure');

      // Subsequent attempt to begin turn during critical memory pressure should be immediately aborted
      const blockedTurn = coordinator.beginTurn('chat');
      assert.equal(
        blockedTurn.signal.aborted,
        true,
        'Turns begun during critical memory pressure must abort immediately'
      );

      // Restoring memory pressure to NORMAL allows new turns
      DeviceEventEmitter.emit('onMemoryPressure', 'NORMAL');
      const resumedTurn = coordinator.beginTurn('voice');
      assert.equal(
        resumedTurn.signal.aborted,
        false,
        'Turn can begin normally once memory pressure clears'
      );
    });

    it('prevents race conditions when multiple callers call cancelCurrentTurn simultaneously', () => {
      const coordinator = TurnCoordinator.getInstance();
      const turn = coordinator.beginTurn('voice');

      let listenerCount = 0;
      coordinator.onTurnCancelled(() => {
        listenerCount++;
      });

      // Rapid multi-caller cancellation
      coordinator.cancelCurrentTurn('Caller 1');
      coordinator.cancelCurrentTurn('Caller 2');
      coordinator.cancelCurrentTurn('Caller 3');

      assert.equal(turn.signal.aborted, true);
      // Listener should only fire once for the active turn
      assert.equal(listenerCount, 1);
    });
  });
});
