import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseClient } from '../src/engine/storage/DatabaseClient';
import { ExecutionRegistry } from '../src/engine/agent/execution/ExecutionRegistry';
import { IdempotencyManager } from '../src/engine/agent/execution/IdempotencyManager';
import { VoiceInstructionService } from '../src/engine/agent/VoiceInstructionService';
import type { VoiceInstructionRequest } from '../src/engine/agent/contracts/AgentTask';
import type { ObservedUIItem } from '../src/engine/agent/contracts/TaskContext';

function req(id: string, transcript: string): VoiceInstructionRequest {
  return {
    requestId: id,
    sessionId: 'sess-int-1',
    utteranceId: `utt-${id}`,
    source: 'in_app_voice',
    transcript,
    locale: 'en-US',
    createdAt: Date.now(),
    signal: new AbortController().signal,
  };
}

const sampleResults: ObservedUIItem[] = [
  { index: 0, title: 'Trailer One', nodeId: 'root/1/0', isClickable: true, observedAt: Date.now() },
  { index: 1, title: 'Trailer Two', nodeId: 'root/1/1', isClickable: true, observedAt: Date.now() },
  { index: 2, title: 'Trailer Three', nodeId: 'root/1/2', isClickable: true, observedAt: Date.now() },
];

describe('Phase 4: Continuous Voice Automation Integration (All Scenarios)', () => {
  beforeEach(async () => {
    ExecutionRegistry.getInstance().clearForTesting();
    IdempotencyManager.getInstance().clearForTesting();
    DatabaseClient.resetInstanceForTesting();
    const db = DatabaseClient.getInstance();
    await db.wipeAllData();
    await db.initializeDatabase();
  });

  it('executes incremental flow: Open YouTube -> Search -> Play 1st -> Play next -> Actually, play 3rd', async () => {
    const svc = VoiceInstructionService.getInstance();
    const executedOps: string[] = [];

    const executor = async (step: { action: { app: string; operation: string; parameters: Record<string, unknown> } }) => {
      executedOps.push(`${step.action.app}:${step.action.operation}:${String(step.action.parameters.index ?? step.action.parameters.query ?? '')}`);
      return {
        success: true,
        message: `Executed ${step.action.operation}`,
        evidenceLevel: 'VERIFIED_COMPLETED' as const,
        verified: true,
      };
    };

    const observeScreen = async () => ({
      foregroundPackage: 'com.google.android.youtube',
      items: sampleResults.map((r) => ({ ...r, observedAt: Date.now() })),
    });

    // 1. Open YouTube
    const t1 = await svc.processInstruction(req('1', 'Open YouTube'), {
      distributionProfile: 'direct',
      networkAllowed: true,
      grantedPermissions: new Set(),
      executor,
      observeScreen,
    });
    assert.equal(t1.status, 'COMPLETED');
    let ctx = await ExecutionRegistry.getInstance().getActiveTaskContext();
    assert.equal(ctx?.currentApp, 'youtube');
    assert.equal(ctx?.status, 'WAITING_FOR_USER_COMMAND');

    // 2. Search for recent movie trailers
    const t2 = await svc.processInstruction(req('2', 'Search for recent movie trailers'), {
      distributionProfile: 'direct',
      networkAllowed: true,
      grantedPermissions: new Set(),
      executor,
      observeScreen,
    });
    assert.equal(t2.status, 'COMPLETED');
    ctx = await ExecutionRegistry.getInstance().getActiveTaskContext();
    assert.equal(ctx?.searchQuery, 'recent movie trailers');
    assert.equal(ctx?.observedResults.length, 3);

    // 3. Play the first one
    const t3 = await svc.processInstruction(req('3', 'Play the first one'), {
      distributionProfile: 'direct',
      networkAllowed: true,
      grantedPermissions: new Set(),
      executor,
      observeScreen,
    });
    assert.equal(t3.status, 'COMPLETED');
    ctx = await ExecutionRegistry.getInstance().getActiveTaskContext();
    assert.equal(ctx?.selectedResultIndex, 0);
    assert.equal(ctx?.playbackState, 'PLAYING');

    // 4. Play the next one (navigates back then selects index 1)
    const t4 = await svc.processInstruction(req('4', 'Play the next one'), {
      distributionProfile: 'direct',
      networkAllowed: true,
      grantedPermissions: new Set(),
      executor,
      observeScreen,
    });
    assert.equal(t4.status, 'COMPLETED');
    assert.equal(t4.steps.length, 2); // BACK + SELECT_RESULT
    ctx = await ExecutionRegistry.getInstance().getActiveTaskContext();
    assert.equal(ctx?.selectedResultIndex, 1);

    // 5. Actually, play the third one (modification -> BACK + SELECT_RESULT index 2)
    const t5 = await svc.processInstruction(req('5', 'Actually, play the third one'), {
      distributionProfile: 'direct',
      networkAllowed: true,
      grantedPermissions: new Set(),
      executor,
      observeScreen,
    });
    assert.equal(t5.status, 'COMPLETED');
    ctx = await ExecutionRegistry.getInstance().getActiveTaskContext();
    assert.equal(ctx?.selectedResultIndex, 2);
    assert.equal(ctx?.selectedResultTitle, 'Trailer Three');
  });

  it('supports switching to Chrome, returning to YouTube, and cancelling', async () => {
    const svc = VoiceInstructionService.getInstance();
    const executor = async () => ({
      success: true,
      message: 'OK',
      evidenceLevel: 'VERIFIED_COMPLETED' as const,
      verified: true,
    });

    await svc.processInstruction(req('s1', 'Open YouTube'), {
      distributionProfile: 'direct',
      networkAllowed: true,
      grantedPermissions: new Set(),
      executor,
    });

    await svc.processInstruction(req('s2', 'Open Chrome'), {
      distributionProfile: 'direct',
      networkAllowed: true,
      grantedPermissions: new Set(),
      executor,
    });

    const paused = await ExecutionRegistry.getInstance().getLatestPausedTaskContext();
    assert.ok(paused);
    assert.equal(paused.currentApp, 'youtube');

    const resumed = await svc.processInstruction(req('s3', 'Go back to YouTube'), {
      distributionProfile: 'direct',
      networkAllowed: true,
      grantedPermissions: new Set(),
      executor,
    });
    assert.equal(resumed.status, 'COMPLETED');
    const active = await ExecutionRegistry.getInstance().getActiveTaskContext();
    assert.equal(active?.currentApp, 'youtube');

    const cancelled = await svc.processInstruction(req('s4', 'Stop'), {
      distributionProfile: 'direct',
      networkAllowed: true,
      grantedPermissions: new Set(),
      executor,
    });
    assert.equal(cancelled.status, 'CANCELLED');
  });

  it('handles complete multi-step command, failed click, unverified playback, stale UI, and ambiguous commands', async () => {
    const svc = VoiceInstructionService.getInstance();

    // Complete multi-step command
    const multi = await svc.processInstruction(
      req('m1', 'Open YouTube, search for recent movie trailers, and play two videos'),
      {
        distributionProfile: 'direct',
        networkAllowed: true,
        grantedPermissions: new Set(),
        executor: async () => ({
          success: true,
          message: 'Verified',
          evidenceLevel: 'VERIFIED_COMPLETED',
          verified: true,
        }),
        observeScreen: async () => ({
          foregroundPackage: 'com.google.android.youtube',
          items: sampleResults.map((r) => ({ ...r, observedAt: Date.now() })),
        }),
      }
    );
    assert.equal(multi.status, 'COMPLETED');
    assert.equal(multi.steps.length, 3);

    // Ambiguous command asks for clarification
    const ambig = await svc.processInstruction(req('m2', 'Search for another'), {
      distributionProfile: 'direct',
      networkAllowed: true,
      grantedPermissions: new Set(),
      executor: async () => ({ success: true, message: 'ok' }),
    });
    assert.equal(ambig.status, 'AWAITING_USER_INPUT');

    // Failed click / unverified playback is never reported as verified
    const failTask = await svc.processInstruction(req('m3', 'Play the first one'), {
      distributionProfile: 'direct',
      networkAllowed: true,
      grantedPermissions: new Set(),
      executor: async () => ({
        success: false,
        message: 'Playback could not be verified.',
        evidenceLevel: 'OUTCOME_UNKNOWN',
        verified: false,
      }),
      observeScreen: async () => ({
        foregroundPackage: 'com.google.android.youtube',
        items: sampleResults.map((r) => ({ ...r, observedAt: Date.now() })),
      }),
    });
    assert.notEqual(failTask.status, 'COMPLETED');
    const ctxAfterFail = await ExecutionRegistry.getInstance().getActiveTaskContext();
    assert.notEqual(ctxAfterFail?.playbackState, 'PLAYING');

    // Unexpected screen (empty observation) asks for input instead of guessing
    await ExecutionRegistry.getInstance().saveTaskContext({
      ...(ctxAfterFail!),
      observedResults: [],
      searchQuery: 'trailers',
    });
    const unexpectedScreen = await svc.processInstruction(req('m4', 'Play the first one'), {
      distributionProfile: 'direct',
      networkAllowed: true,
      grantedPermissions: new Set(),
      executor: async () => ({ success: true, message: 'ok' }),
      observeScreen: async () => ({ foregroundPackage: 'com.android.settings', items: [] }),
    });
    assert.equal(unexpectedScreen.status, 'AWAITING_USER_INPUT');
  });
});
