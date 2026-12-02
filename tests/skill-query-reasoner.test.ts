import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { SkillQueryReasoner } from '../src/engine/skills/SkillQueryReasoner';
import { SkillRegistry } from '../src/engine/skills/SkillRegistry';
import type { IModelRuntime } from '../src/engine/ai/IModelRuntime';

function createMockRuntime(response: string, ready = true): IModelRuntime {
  return {
    isReady: () => ready,
    initialize: async () => true,
    generate: async () => response,
    stop: async () => {},
    getRuntimeName: () => 'MockLLMRuntime',
    getLastError: () => null,
  };
}

describe('SkillQueryReasoner', () => {
  beforeEach(() => {
    SkillRegistry.getInstance();
  });

  it('uses the LLM to understand natural-language note/task queries before execution', async () => {
    const runtime = createMockRuntime(
      JSON.stringify({
        matched: true,
        skillId: 'notes',
        action: 'create',
        params: {
          title: 'Weekend groceries',
          content: 'Buy milk and eggs',
          category: 'task',
          priority: 'high',
        },
        confidence: 0.94,
      })
    );

    const result = await SkillQueryReasoner.understand(
      'Jot down a high priority task to buy milk and eggs for the weekend',
      runtime
    );

    assert.ok(result && result.matched);
    assert.equal(result.skillId, 'notes');
    assert.equal(result.action, 'create');
    assert.equal(result.params.category, 'task');
    assert.equal(result.params.priority, 'high');
    assert.equal(result.params.title, 'Weekend groceries');
  });

  it('handles markdown-fenced JSON responses from the LLM', async () => {
    const runtime = createMockRuntime(
      '```json\n{"matched":true,"skillId":"calendar","action":"create","params":{"title":"Dentist","leadTimeMinutes":30},"confidence":0.88}\n```'
    );

    const result = await SkillQueryReasoner.understand('Dentist appointment with 30m alert', runtime);
    assert.ok(result && result.matched);
    assert.equal(result.skillId, 'calendar');
    assert.equal(result.action, 'create');
    assert.equal(result.params.leadTimeMinutes, 30);
  });

  it('returns matched=false for general conversational queries', async () => {
    const runtime = createMockRuntime(
      JSON.stringify({
        matched: false,
        skillId: null,
        action: null,
        params: {},
        confidence: 0.92,
      })
    );

    const result = await SkillQueryReasoner.understand('Why is the sky blue?', runtime);
    assert.deepEqual(result, { matched: false, confidence: 0.92 });
  });

  it('returns null when skillId/action is invalid or confidence is too low', async () => {
    const invalidSkill = createMockRuntime(
      JSON.stringify({ matched: true, skillId: 'nonexistent', action: 'run', params: {}, confidence: 0.9 })
    );
    assert.equal(await SkillQueryReasoner.understand('test', invalidSkill), null);

    const lowConfidence = createMockRuntime(
      JSON.stringify({ matched: true, skillId: 'notes', action: 'create', params: {}, confidence: 0.2 })
    );
    assert.equal(await SkillQueryReasoner.understand('test', lowConfidence), null);
  });

  it('returns null when runtime is not ready or signal is aborted', async () => {
    const unready = createMockRuntime('{}', false);
    assert.equal(await SkillQueryReasoner.understand('create a note', unready), null);

    const controller = new AbortController();
    controller.abort();
    const ready = createMockRuntime('{}', true);
    assert.equal(
      await SkillQueryReasoner.understand('create a note', ready, { signal: controller.signal }),
      null
    );
  });
});
