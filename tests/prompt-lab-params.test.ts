import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PROMPT_LAB_PARAMS,
  validatePromptLabParams,
} from '../src/features/lab/PromptLabConfig';

test('PromptLabConfig accepts valid defaults and bounds', () => {
  const valid = validatePromptLabParams(DEFAULT_PROMPT_LAB_PARAMS);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.temperature, 0.7);
    assert.equal(valid.data.topK, 40);
    assert.equal(valid.data.topP, 0.95);
  }
});

test('PromptLabConfig rejects out-of-bounds temperature, topK, and topP', () => {
  assert.equal(validatePromptLabParams({ temperature: -0.1 }).ok, false);
  assert.equal(validatePromptLabParams({ temperature: 2.5 }).ok, false);
  assert.equal(validatePromptLabParams({ topK: 0 }).ok, false);
  assert.equal(validatePromptLabParams({ topK: 200 }).ok, false);
  assert.equal(validatePromptLabParams({ topP: 0.01 }).ok, false);
  assert.equal(validatePromptLabParams({ topP: 1.2 }).ok, false);
});
