import assert from 'node:assert/strict';
import test from 'node:test';
import { executeWorkflow, type WorkflowSkillAdapter } from '../src/engine/skills/WorkflowExecutor';

function adapter(options: {
  failActions?: string[];
  tier?: 1 | 2 | 3;
  confirmationAllowed?: boolean;
} = {}) {
  const executed: string[] = [];
  const skillAdapter: WorkflowSkillAdapter = {
    getSkill: () => ({ supportedActions: ['run', 'fail'], securityTier: options.tier ?? 1 }),
    executeSkill: async (_id, action) => {
      executed.push(action);
      return options.failActions?.includes(action)
        ? { success: false, message: `${action} failed` }
        : { success: true, message: `${action} completed` };
    },
    canRunWithoutConfirmation: () => options.confirmationAllowed ?? true,
  };
  return { skillAdapter, executed };
}

const context = { sessionId: 'test', timestamp: 1, isConfirmedByUser: false };

test('workflow executes dependencies first and respects declared ordering', async () => {
  const { skillAdapter, executed } = adapter();
  const result = await executeWorkflow({
    workflow: 'ordered steps',
    steps: [
      { id: 'second', skillId: 'calculator', action: 'run', params: {}, dependsOn: ['first'] },
      { id: 'first', skillId: 'calculator', action: 'run', params: {}, dependsOn: [] },
    ],
  }, skillAdapter, context);

  assert.equal(result.success, true);
  assert.deepEqual(executed, ['run', 'run']);
  assert.deepEqual((result.data as any).stepResults.map((step: any) => step.id), ['first', 'second']);
});

test('workflow validation rejects cycles and unknown dependencies before any side effects', async () => {
  const { skillAdapter, executed } = adapter();
  const cyclic = await executeWorkflow({
    workflow: 'cyclic steps',
    steps: [
      { id: 'a', skillId: 'calculator', action: 'run', params: {}, dependsOn: ['b'] },
      { id: 'b', skillId: 'calculator', action: 'run', params: {}, dependsOn: ['a'] },
    ],
  }, skillAdapter, context);

  assert.equal(cyclic.error, 'INVALID_WORKFLOW');
  const missingDependency = await executeWorkflow({
    workflow: 'missing dependency',
    steps: [
      { id: 'a', skillId: 'calculator', action: 'run', params: {}, dependsOn: ['missing'] },
    ],
  }, skillAdapter, context);
  assert.equal(missingDependency.error, 'INVALID_WORKFLOW');
  assert.equal(executed.length, 0);
});

test('workflow rejects confirmation-required steps before running any step', async () => {
  const { skillAdapter, executed } = adapter({ tier: 3 });
  const result = await executeWorkflow({
    workflow: 'sensitive step',
    steps: [
      { id: 'safe', skillId: 'calculator', action: 'run', params: {}, dependsOn: [] },
      { id: 'sensitive', skillId: 'email', action: 'run', params: {}, dependsOn: ['safe'] },
    ],
  }, skillAdapter, context);

  assert.equal(result.error, 'WORKFLOW_CONFIRMATION_REQUIRED');
  assert.equal(executed.length, 0);
});

test('workflow skips dependent steps after failure but continues independent steps', async () => {
  const { skillAdapter, executed } = adapter({ failActions: ['fail'] });
  const result = await executeWorkflow({
    workflow: 'failure propagation',
    steps: [
      { id: 'failed', skillId: 'calculator', action: 'fail', params: {}, dependsOn: [] },
      { id: 'dependent', skillId: 'calculator', action: 'run', params: {}, dependsOn: ['failed'] },
      { id: 'independent', skillId: 'calculator', action: 'run', params: {}, dependsOn: [] },
    ],
  }, skillAdapter, context);

  assert.equal(result.success, false);
  assert.deepEqual(executed, ['fail', 'run']);
  assert.match(result.message, /dependent: Skipped/);
});

test('workflow cancellation prevents starting the next step', async () => {
  const controller = new AbortController();
  const executed: string[] = [];
  const skillAdapter: WorkflowSkillAdapter = {
    getSkill: () => ({ supportedActions: ['run'], securityTier: 1 }),
    executeSkill: async (_id, _action, _params, stepContext) => {
      executed.push(stepContext.sessionId);
      controller.abort();
      return { success: true, message: 'first step completed' };
    },
    canRunWithoutConfirmation: () => true,
  };
  const result = await executeWorkflow({
    workflow: 'cancel workflow',
    steps: [
      { id: 'first', skillId: 'calculator', action: 'run', params: {}, dependsOn: [] },
      { id: 'second', skillId: 'calculator', action: 'run', params: {}, dependsOn: ['first'] },
    ],
  }, skillAdapter, { ...context, signal: controller.signal });

  assert.equal(result.success, false);
  assert.equal(executed.length, 1);
  assert.match(result.message, /cancelled/);
});
