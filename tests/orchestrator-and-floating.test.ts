import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AgentOrchestratorSkill } from '../src/engine/skills/AgentOrchestratorSkill';
import { AgentSessionCoordinator } from '../src/services/AgentSessionCoordinator';
import { NativeScreenPerceptionAdapter } from '../src/engine/agent/NativeScreenPerceptionAdapter';

describe('AgentOrchestrator Auto-Planning, Global 1-Tap Orb & NativeScreenPerceptionAdapter', () => {
  it('AgentOrchestratorSkill auto-plans natural-language compound tasks without pre-supplied steps', async () => {
    const orchestrator = new AgentOrchestratorSkill();
    const res = await orchestrator.execute('orchestrate', {
      task: 'calculate 2 + 3 and then calculate 10 * 5',
    });

    assert.equal(res.success, true);
    assert.ok(res.message.includes('Completed') || res.message.includes('50') || res.message.includes('5'));
  });

  it('AgentSessionCoordinator toggles 1-tap continuous wake and 1-tap stop across active states', async () => {
    let audioState: 'IDLE' | 'LISTENING' | 'PROCESSING' | 'ASSISTANT_SPEAKING' = 'IDLE';
    let startedContinuous: boolean | null = null;
    let endedCount = 0;

    const fakeCap = {
      getDiagnostics: async () => ({ recordAudioGranted: true }),
      authorizeCaptureStart: async () => ({ success: true, usedTrampoline: false }),
    };
    const fakeVoice = {
      startSession: async (continuous: boolean) => {
        startedContinuous = continuous;
        audioState = 'LISTENING';
      },
      endSession: async () => {
        endedCount += 1;
        audioState = 'IDLE';
      },
    };
    const fakeAudio = {
      getState: () => audioState,
    };

    const coordinator = new AgentSessionCoordinator(
      fakeCap as never,
      fakeVoice as never,
      fakeAudio as never
    );

    // 1st tap (IDLE -> continuous wake)
    await coordinator.handleOverlayTap();
    assert.equal(startedContinuous, true);
    assert.equal(audioState, 'LISTENING');

    // 2nd tap (LISTENING -> 1-tap stop)
    await coordinator.handleOverlayTap();
    assert.equal(endedCount, 1);
    assert.equal(audioState, 'IDLE');

    // Tap while PROCESSING or ASSISTANT_SPEAKING -> also 1-tap stop
    audioState = 'PROCESSING';
    await coordinator.handleOverlayTap();
    assert.equal(endedCount, 2);

    audioState = 'ASSISTANT_SPEAKING';
    await coordinator.handleOverlayTap();
    assert.equal(endedCount, 3);
  });

  it('NativeScreenPerceptionAdapter handles unavailable native bridge safely', async () => {
    const adapter = new NativeScreenPerceptionAdapter();
    assert.equal(adapter.isAccessibilityAvailable(), false);
    const tree = await adapter.inspectScreen();
    assert.ok(tree.includes('nodes'));
  });
});
