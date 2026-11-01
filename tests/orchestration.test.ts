import assert from 'node:assert/strict';
import test from 'node:test';
import { executeWorkflow, type WorkflowSkillAdapter } from '../src/engine/skills/WorkflowExecutor';
import { containsToolCallSyntax, normalizeToolCallOutput } from '../src/engine/orchestrator/ToolCallNormalizer';
import { classifyAttachmentType, formatAttachmentSize } from '../src/engine/documents/AttachmentMetadata';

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

test('tool call normalizer accepts JSON, markdown, function-call, and XML forms', () => {
  assert.deepEqual(normalizeToolCallOutput('{"tool":"create_reminder","params":{"title":"Call"}}'), {
    tool: 'create_reminder',
    params: { title: 'Call' },
  });

  test('attachment metadata recognizes supported media types and displays file size', () => {
    assert.equal(classifyAttachmentType('scan.pdf', 'application/octet-stream'), 'pdf');
    assert.equal(classifyAttachmentType('photo.jpg', 'image/jpeg'), 'image');
    assert.equal(classifyAttachmentType('report.xlsx', ''), 'spreadsheet');
    assert.equal(classifyAttachmentType('voice.m4a', ''), 'audio');
    assert.equal(classifyAttachmentType('clip.mp4', ''), 'video');
    assert.equal(classifyAttachmentType('notes.txt', 'text/plain'), 'text');
    assert.equal(classifyAttachmentType('archive.bin', ''), 'unknown');
    assert.equal(formatAttachmentSize(128), '128 B');
    assert.equal(formatAttachmentSize(1536), '1.5 KB');
    assert.equal(formatAttachmentSize(2 * 1024 * 1024), '2.0 MB');
  });
  assert.deepEqual(normalizeToolCallOutput('```json\n{"toolName":"email.compose","arguments":"{\\"to\\":\\"a@example.com\\"}"}\n```'), {
    tool: 'email.compose',
    params: { to: 'a@example.com' },
  });
  assert.deepEqual(normalizeToolCallOutput('{"function_call":{"name":"reminders.list","arguments":"{}"}}'), {
    tool: 'reminders.list',
    params: {},
  });
  assert.deepEqual(normalizeToolCallOutput('<tool_call><name>compose_email</name><arguments>{"to":"a@example.com"}</arguments></tool_call>'), {
    tool: 'compose_email',
    params: { to: 'a@example.com' },
  });
  assert.equal(normalizeToolCallOutput('{"tool":"x","params":[]}'), null);
  assert.equal(normalizeToolCallOutput('{"tool_calls":[{"function":{"name":"a","arguments":"{}"}},{"function":{"name":"b","arguments":"{}"}}]}'), null);
  assert.equal(containsToolCallSyntax('{"tool_calls":[{"function":{}},{"function":{}}]}'), true);
  assert.equal(containsToolCallSyntax('The tool is unavailable.'), false);
});
