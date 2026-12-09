import assert from 'node:assert/strict';
import test from 'node:test';
import { StreamingTokenBuffer } from '../src/engine/conversation/StreamingTokenBuffer';

test('StreamingTokenBuffer batches tokens and notifies only the active message subscriber', async () => {
  const checkpoints: Array<{ id: string; text: string }> = [];
  const buffer = new StreamingTokenBuffer({
    flushIntervalMs: 25,
    checkpointIntervalMs: 100,
    onCheckpoint: (id, text) => checkpoints.push({ id, text }),
  });

  const msg1Updates: string[] = [];
  const msg2Updates: string[] = [];

  const unsub1 = buffer.subscribe('msg-1', (text) => msg1Updates.push(text));
  const unsub2 = buffer.subscribe('msg-2', (text) => msg2Updates.push(text));

  buffer.start('msg-1');
  buffer.pushToken('msg-1', 'Hello');
  buffer.pushToken('msg-1', ' world');
  buffer.pushToken('msg-1', '!');

  // Batched: no synchronous emission for each token
  assert.deepEqual(msg1Updates, ['']);
  assert.deepEqual(msg2Updates, []);

  await new Promise((resolve) => setTimeout(resolve, 45));

  assert.deepEqual(msg1Updates, ['', 'Hello world!']);
  assert.deepEqual(msg2Updates, []);

  const finalText = buffer.complete('msg-1');
  assert.equal(finalText, 'Hello world!');
  assert.equal(checkpoints.at(-1)?.text, 'Hello world!');

  unsub1();
  unsub2();
});

test('StreamingTokenBuffer cancel flushes and checkpoints partial reply cleanly', () => {
  const checkpoints: Array<{ id: string; text: string }> = [];
  const buffer = new StreamingTokenBuffer({
    flushIntervalMs: 50,
    onCheckpoint: (id, text) => checkpoints.push({ id, text }),
  });

  const updates: string[] = [];
  const unsub = buffer.subscribe('msg-cancel', (text) => updates.push(text));

  buffer.start('msg-cancel');
  buffer.pushToken('msg-cancel', 'Partial ');
  buffer.pushToken('msg-cancel', 'reply');

  const partial = buffer.cancel('msg-cancel');
  assert.equal(partial, 'Partial reply');
  assert.equal(updates.at(-1), 'Partial reply');
  assert.equal(checkpoints.at(-1)?.text, 'Partial reply');

  unsub();
});
