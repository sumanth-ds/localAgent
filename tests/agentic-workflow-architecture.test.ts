import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyWorkflowTask,
  executeWorkflowPlan,
  maxPlanStepsForTier,
  openDeviceNetworkSettings,
  planUserCommand,
  type NetworkChecker,
} from '../src/engine/orchestrator/AgenticWorkflowEngine';
import { buildToolSchemasDescription } from '../src/engine/tools/ToolDiscovery';
import { SearchLocalDocsTool } from '../src/engine/tools/SearchLocalDocsTool';
import { SaveReportTool } from '../src/engine/tools/SaveReportTool';
import { useNotesStore } from '../src/state/useNotesStore';
import { AIOrchestrator } from '../src/engine/orchestrator/AIOrchestrator';

describe('AgenticWorkflowEngine (Mobile & Latency-Focused Architecture)', () => {
  it('routes simple todo commands to Loop A Reflex with 1 step', () => {
    const classification = classifyWorkflowTask('add task buy milk');
    assert.equal(classification.loop, 'LOOP_A_REFLEX');
    assert.equal(classification.taskType, 'todo_command');
    assert.equal(classification.requiresInternet, false);

    const plan = planUserCommand('add task buy milk', { tier: 3 });
    assert.equal(plan.steps.length, 1);
    assert.equal(plan.maxSteps, 2);
  });

  it('caps Loop B plan steps by device tier (4 / 3 / 2)', () => {
    assert.equal(maxPlanStepsForTier(1), 4);
    assert.equal(maxPlanStepsForTier(2), 3);
    assert.equal(maxPlanStepsForTier(3), 2);

    const tier1Plan = planUserCommand('research and compare 5 laptops and save report', { tier: 1 });
    assert.equal(tier1Plan.steps.length, 4);
    assert.deepEqual(
      tier1Plan.steps.map((s) => s.stage),
      ['RESEARCH', 'ANALYZE', 'CREATE', 'EXECUTE_VERIFY']
    );

    const tier3Plan = planUserCommand('research and compare 5 laptops and save report', { tier: 3 });
    assert.equal(tier3Plan.steps.length, 2);
  });

  it('executes 6-stage research & report workflow with postcondition verification', async () => {
    const plan = planUserCommand('compare 5 options under budget and save report', { tier: 1 });
    const stagesSeen: string[] = [];

    const result = await executeWorkflowPlan(
      plan,
      async (step) => ({
        success: true,
        verified: true,
        message: `Completed ${step.tool}`,
      }),
      {
        onStageChange: (updated) => {
          stagesSeen.push(updated.currentStage);
        },
      }
    );

    assert.equal(result.status, 'COMPLETED');
    assert.ok(stagesSeen.includes('RESEARCH'));
    assert.ok(stagesSeen.includes('ANALYZE'));
    assert.ok(stagesSeen.includes('CREATE'));
    assert.ok(stagesSeen.includes('EXECUTE_VERIFY'));
    assert.equal(stagesSeen.at(-1), 'COMPLETED');
  });

  it('pauses internet-dependent tasks (book ticket / order dress) in WAITING_FOR_NETWORK when offline and resumes when online', async () => {
    let online = false;
    let settingsOpened = false;
    const checker: NetworkChecker = {
      isInternetAvailable: () => online,
      openNetworkSettingsPanel: () => {
        settingsOpened = true;
        return true;
      },
    };

    const plan = planUserCommand('order a red dress on Myntra', { tier: 1 });
    assert.equal(plan.taskType, 'order_or_booking');
    assert.equal(plan.requiresInternet, true);

    let executedCount = 0;
    const offlineResult = await executeWorkflowPlan(
      plan,
      async () => {
        executedCount += 1;
        return { success: true, verified: true, message: 'ok' };
      },
      { networkChecker: checker }
    );

    assert.equal(offlineResult.status, 'WAITING_FOR_NETWORK');
    assert.equal(executedCount, 0);
    assert.match(offlineResult.summary, /Turn on Wi-Fi or mobile data/i);

    assert.equal(openDeviceNetworkSettings(checker), true);
    assert.equal(settingsOpened, true);

    // Simulate user enabling network and resuming the paused plan
    online = true;
    const resumedResult = await executeWorkflowPlan(
      offlineResult.plan,
      async () => {
        executedCount += 1;
        return { success: true, verified: true, message: 'ok' };
      },
      { networkChecker: checker }
    );

    assert.equal(resumedResult.status, 'COMPLETED');
    assert.equal(executedCount, 3);
  });

  it('bounds retrieved tool schemas in ToolDiscovery to 12 by default', () => {
    const fakeSkills = Array.from({ length: 20 }, (_, i) => ({
      id: `notes` as const,
      name: `Skill ${i}`,
      supportedActions: ['create'],
      description: `Skill description ${i}`,
    }));
    const desc = buildToolSchemasDescription(undefined, fakeSkills);
    const matches = desc.match(/Skill description \d+/g) ?? [];
    assert.equal(matches.length, 12);
  });

  it('executes SearchLocalDocsTool, SaveReportTool, and AIOrchestrator 6-stage research workflow end-to-end', async () => {
    useNotesStore.getState().clearAll();
    useNotesStore.getState().addNote('Laptop Options', 'Option A: 45000, Option B: 48000', ['laptop']);

    const searchRes = (await SearchLocalDocsTool.execute(
      { query: 'Laptop', limit: 5 },
      { sessionId: 'sess_1', timestamp: Date.now(), isConfirmedByUser: true }
    )) as { sourceCount: number };
    assert.equal(searchRes.sourceCount, 1);

    const saveRes = (await SaveReportTool.execute(
      { title: 'Laptop Comparison', content: 'Compared 2 local options.' },
      { sessionId: 'sess_1', timestamp: Date.now(), isConfirmedByUser: true }
    )) as { verified: boolean; status: string };
    assert.equal(saveRes.status, 'success');
    assert.equal(saveRes.verified, true);

    const reply = await AIOrchestrator.getInstance().processUtterance(
      'compare 5 options under budget and save report',
      false
    );
    assert.match(reply, /Task completed\. Report saved and verified/i);
  });
});
