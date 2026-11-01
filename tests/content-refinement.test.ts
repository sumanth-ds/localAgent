import assert from 'node:assert/strict';
import test from 'node:test';
import { ContentRefinementEngine } from '../src/engine/content/ContentRefinementEngine';
import {
  decideContentRefinement,
  isExplicitContentRefinementRequest,
  normalizeContentOperation,
} from '../src/engine/content/ContentRefinementPolicy';
import { validateRefinedContent } from '../src/engine/content/ContentRefinementValidator';
import type { IModelRuntime } from '../src/engine/ai/IModelRuntime';
import type { ModelRuntimeOptions } from '../src/types/model';

class FakeRuntime implements IModelRuntime {
  calls = 0;
  output = 'Refined content.';
  error?: Error;
  prompt = '';

  async initialize(): Promise<boolean> { return true; }
  async generate(prompt: string, _options: ModelRuntimeOptions): Promise<string> {
    this.calls += 1;
    this.prompt = prompt;
    if (this.error) throw this.error;
    return this.output;
  }
  async cancel(): Promise<void> {}
  isReady(): boolean { return true; }
  getRuntimeName(): string { return 'Test local model'; }
  getLastError(): string | null { return null; }
}

test('refinement policies skip operational actions and preserve optional defaults', () => {
  for (const [skillId, action] of [
    ['reminders', 'create'],
    ['file', 'delete'],
    ['file', 'rename'],
    ['calendar', 'create'],
    ['email', 'send'],
    ['notes', 'create'],
  ]) {
    const result = decideContentRefinement({
      skillId,
      action,
      operation: 'REWRITE',
      content: 'Keep exact content',
      userRequested: true,
    });
    assert.equal(result.required, false, `${skillId}.${action} must not be rewritten`);
    assert.equal(result.decision, 'NOT_REQUIRED');
  }

  const optional = decideContentRefinement({
    skillId: 'email',
    action: 'compose',
    operation: 'PROFESSIONALIZE',
    content: 'Email body',
  });
  assert.equal(optional.decision, 'OPTIONAL');
  assert.equal(optional.required, false);

  const requested = decideContentRefinement({
    skillId: 'email',
    action: 'compose',
    operation: 'PROFESSIONALIZE',
    content: 'Email body',
    userRequested: true,
  });
  assert.equal(requested.decision, 'USER_REQUESTED');
  assert.equal(requested.required, true);
});

test('transformation policies require AI only for content operations', () => {
  const examples = [
    ['document_summary', 'summarize', 'SUMMARIZE'],
    ['translation', 'translate', 'TRANSLATE'],
    ['writing_assistant', 'rewrite', 'REWRITE'],
  ] as const;
  for (const [skillId, action, operation] of examples) {
    const result = decideContentRefinement({
      skillId,
      action,
      operation,
      content: 'Source content',
      userRequested: true,
    });
    assert.equal(result.decision, 'REQUIRED');
    assert.equal(result.required, true);
  }
  assert.equal(normalizeContentOperation('correct grammar'), 'GRAMMAR_FIX');
  assert.equal(normalizeContentOperation('make shorter'), 'SHORTEN');
  const notRequested = decideContentRefinement({
    skillId: 'document_summary',
    action: 'summarize',
    operation: 'SUMMARIZE',
    content: 'Source content',
  });
  assert.equal(notRequested.decision, 'NOT_REQUIRED');
});

test('intent gate only permits refinement when the user explicitly asks for it', () => {
  assert.equal(isExplicitContentRefinementRequest('What is professional writing?', 'writing_assistant', 'rewrite'), false);
  assert.equal(isExplicitContentRefinementRequest('Summarize this document', 'document_summary', 'summarize'), true);
  assert.equal(isExplicitContentRefinementRequest('Translate hello into Hindi', 'translation', 'translate'), true);
  assert.equal(isExplicitContentRefinementRequest('Email body: I work professionally.', 'email', 'compose'), false);
  assert.equal(isExplicitContentRefinementRequest('Write professionally and email it to me@example.com saying hello', 'email', 'compose'), true);
});

test('validator preserves email, phone, URL, date, time, amount, file ID, and names', () => {
  const original = 'Email John Smith at john.smith@example.com or +1 (415) 555-0134. Visit https://example.com/report-final-v3.pdf on 2026-11-01 at 9:30 AM; budget $500.';
  const kept = validateRefinedContent(
    original,
    'Please email John Smith at john.smith@example.com or +1 (415) 555-0134. Visit https://example.com/report-final-v3.pdf on 2026-11-01 at 9:30 AM; budget $500.',
    'PROFESSIONALIZE',
  );
  assert.equal(kept.valid, true);

  const changed = validateRefinedContent(
    original,
    'Please email John Smith at john.smith@example.com or +1 (415) 555-0134. Visit https://example.com/report-final-v3.pdf on 2026-11-01 at 9:30 AM; budget $5,000.',
    'PROFESSIONALIZE',
  );
  assert.equal(changed.valid, false);
  assert.equal(changed.content, original);
});

test('refinement uses deterministic local changes without an LLM when sufficient', async () => {
  const engine = new ContentRefinementEngine();
  const runtime = new FakeRuntime();
  const result = await engine.refine({
    skillId: 'writing_assistant',
    action: 'rewrite',
    operation: 'GRAMMAR_FIX',
    content: '  hello   world  ',
    instruction: 'trim whitespace and remove extra spaces',
    userRequested: true,
  }, runtime);

  assert.equal(runtime.calls, 0);
  assert.equal(result.transformation.transformed, 'hello world');
  assert.equal(result.transformation.model, 'deterministic');
  assert.equal(result.decision.reason, 'DETERMINISTIC_SUFFICIENT');
});

test('a deterministic operation that needs no changes does not invoke the model', async () => {
  const engine = new ContentRefinementEngine();
  const runtime = new FakeRuntime();
  const result = await engine.refine({
    skillId: 'writing_assistant',
    action: 'rewrite',
    operation: 'GRAMMAR_FIX',
    content: 'Already clean.',
    instruction: 'trim whitespace',
    userRequested: true,
  }, runtime);

  assert.equal(runtime.calls, 0);
  assert.equal(result.status, 'unchanged');
  assert.equal(result.transformation.transformed, 'Already clean.');
  assert.equal(result.decision.reason, 'DETERMINISTIC_SUFFICIENT');
});

test('unrequested content tools do not refine or produce success-shaped results', async () => {
  const engine = new ContentRefinementEngine();
  const runtime = new FakeRuntime();
  const original = 'Original content.';
  const result = await engine.refine({
    skillId: 'writing_assistant',
    action: 'rewrite',
    operation: 'REWRITE',
    content: original,
    instruction: 'Rewrite this.',
    userRequested: false,
  }, runtime);

  assert.equal(runtime.calls, 0);
  assert.equal(result.decision.required, false);
  assert.equal(result.transformation.transformed, original);
  assert.equal(result.status, 'unchanged');
});

test('refinement prompt contains only content-specific instructions and protected values', async () => {
  const engine = new ContentRefinementEngine();
  const runtime = new FakeRuntime();
  runtime.output = 'Please contact John at john@example.com on 2026-11-01.';
  const result = await engine.refine({
    skillId: 'writing_assistant',
    action: 'rewrite',
    operation: 'PROFESSIONALIZE',
    content: 'john@example.com Contact John on 2026-11-01',
    instruction: 'Make this professional.',
    userRequested: true,
  }, runtime);

  assert.equal(result.status, 'transformed');
  assert.equal(runtime.calls, 1);
  assert.match(runtime.prompt, /content-only refinement engine/);
  assert.match(runtime.prompt, /john@example\.com/);
  assert.doesNotMatch(runtime.prompt, /Available tools:/);
});

test('email operational parameters are never included in the refinement input', async () => {
  const engine = new ContentRefinementEngine();
  const runtime = new FakeRuntime();
  runtime.output = 'Please let me know if you have any questions.';
  const result = await engine.refine({
    skillId: 'email',
    action: 'compose',
    operation: 'PROFESSIONALIZE',
    content: 'Let me know if you have questions.',
    instruction: 'Make the email body professional.',
    userRequested: true,
  }, runtime);

  assert.equal(result.status, 'transformed');
  assert.doesNotMatch(runtime.prompt, /to:|account:|recipient:/i);
});

test('model failures, malformed and empty output preserve the original', async () => {
  const engine = new ContentRefinementEngine();
  const runtime = new FakeRuntime();
  const request = {
    skillId: 'writing_assistant',
    action: 'rewrite',
    operation: 'REWRITE' as const,
    content: 'Original John has $500.',
    instruction: 'Rewrite this.',
    userRequested: true,
  };

  runtime.error = new Error('inference timed out');
  const failed = await engine.refine(request, runtime);
  assert.equal(failed.status, 'fallback');
  assert.equal(failed.transformation.transformed, request.content);

  runtime.error = undefined;
  runtime.output = '{"content":';
  const malformed = await engine.refine(request, runtime);
  assert.equal(malformed.status, 'fallback');
  assert.equal(malformed.transformation.transformed, request.content);

  runtime.output = '   ';
  const empty = await engine.refine(request, runtime);
  assert.equal(empty.status, 'fallback');
  assert.equal(empty.transformation.transformed, request.content);
});

test('changed protected values and oversized input fall back without altering source', async () => {
  const engine = new ContentRefinementEngine();
  const runtime = new FakeRuntime();
  const original = 'Send the report to john@example.com for $500.';
  runtime.output = 'Send the report to john@example.com for $5,000.';
  const changed = await engine.refine({
    skillId: 'writing_assistant',
    action: 'rewrite',
    operation: 'PROFESSIONALIZE',
    content: original,
    instruction: 'Professionalize.',
    userRequested: true,
  }, runtime);
  assert.equal(changed.status, 'fallback');
  assert.equal(changed.transformation.transformed, original);

  const longOriginal = 'x'.repeat(16001);
  const longResult = await engine.refine({
    skillId: 'document_summary',
    action: 'summarize',
    operation: 'SUMMARIZE',
    content: longOriginal,
    instruction: 'Summarize.',
    userRequested: true,
  }, runtime);
  assert.equal(longResult.status, 'fallback');
  assert.equal(longResult.transformation.transformed, longOriginal);
});

test('aborted refinement does not return a success-shaped fallback', async () => {
  const engine = new ContentRefinementEngine();
  const controller = new AbortController();
  const runtime = new FakeRuntime();
  runtime.generate = async () => {
    controller.abort();
    return 'Changed text';
  };

  await assert.rejects(engine.refine({
    skillId: 'writing_assistant',
    action: 'rewrite',
    operation: 'REWRITE',
    content: 'Original text',
    instruction: 'Rewrite.',
    userRequested: true,
  }, runtime, controller.signal), /cancelled/i);
});

test('model timeout aborts generation and preserves the original', async () => {
  const engine = new ContentRefinementEngine(10);
  const runtime = new FakeRuntime();
  runtime.generate = async (_prompt, options) => new Promise<string>((_resolve, reject) => {
    options.signal?.addEventListener('abort', () => reject(new Error('generation aborted')), { once: true });
  });
  const original = 'Original text must remain available.';
  const result = await engine.refine({
    skillId: 'writing_assistant',
    action: 'rewrite',
    operation: 'REWRITE',
    content: original,
    instruction: 'Rewrite.',
    userRequested: true,
  }, runtime);

  assert.equal(result.status, 'fallback');
  assert.equal(result.transformation.transformed, original);
  assert.match(result.error || '', /timed out/i);
});
