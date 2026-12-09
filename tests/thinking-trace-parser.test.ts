import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseThinkingResponse,
  stripThinkingForHistory,
  stripThinkingForSpeech,
} from '../src/engine/ai/ThinkingTraceParser';

test('parses Gemma 4 <|channel>thought ... <channel|> blocks', () => {
  const raw = '<|channel>thought\nStep 1: check calendar\nStep 2: summarize<channel|>You have 2 meetings today.';
  const parsed = parseThinkingResponse(raw, { format: 'auto', isStreaming: false });

  assert.equal(parsed.format, 'gemma4');
  assert.equal(parsed.thought, 'Step 1: check calendar\nStep 2: summarize');
  assert.equal(parsed.answer, 'You have 2 meetings today.');
  assert.equal(parsed.isThinkingInProgress, false);
});

test('parses Qwen 3 <think>...</think> blocks', () => {
  const raw = '<think>Calculating 2+2</think>\nThe answer is 4.';
  const parsed = parseThinkingResponse(raw, { format: 'auto', isStreaming: false });

  assert.equal(parsed.format, 'qwen3');
  assert.equal(parsed.thought, 'Calculating 2+2');
  assert.equal(parsed.answer, 'The answer is 4.');
  assert.equal(parsed.isThinkingInProgress, false);
});

test('handles tags split across streaming chunks and unclosed blocks on cancel', () => {
  const partialTag = parseThinkingResponse('<|chan', { isStreaming: true });
  assert.equal(partialTag.answer, '');
  assert.equal(partialTag.thought, '');

  const inProgress = parseThinkingResponse('<|channel>thought\nReasoning in progress<chan', {
    isStreaming: true,
  });
  assert.equal(inProgress.format, 'gemma4');
  assert.equal(inProgress.thought, 'Reasoning in progress');
  assert.equal(inProgress.isThinkingInProgress, true);

  const cancelled = parseThinkingResponse('<|channel>thought\nPartial thought without closing', {
    isStreaming: false,
  });
  assert.equal(cancelled.format, 'gemma4');
  assert.equal(cancelled.thought, 'Partial thought without closing');
  assert.equal(cancelled.isThinkingInProgress, false);
});

test('stripThinkingForHistory removes prior thoughts unless intra-turn tool thoughts are preserved', () => {
  const raw = '<|channel>thought\nInternal check<channel|>Done.';
  assert.equal(stripThinkingForHistory(raw), 'Done.');
  assert.equal(stripThinkingForHistory(raw, { preserveIntraTurnToolThoughts: true }), raw);
  assert.equal(stripThinkingForSpeech(raw), 'Done.');
});
