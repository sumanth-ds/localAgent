import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryEngine } from '../src/engine/memory/MemoryEngine';
import { decryptVaultPayload, encryptVaultPayload } from '../src/engine/memory/MemoryVaultCipher';
import type { MemoryRecord } from '../src/types/memory';

const record = (overrides: Partial<MemoryRecord>): MemoryRecord => ({
  id: 'm1', factText: 'Use the local model', category: 'PROJECT', scope: 'global', confidence: 1, importance: 1,
  source: 'explicit_user', lifetime: 'permanent', accessCount: 0, createdAt: 1, updatedAt: 1, isActive: true, ...overrides,
});

test('explicit memory commands identify scope and do-not-save requests', () => {
  assert.deepEqual(MemoryEngine.parseCommand('Remember that I prefer TypeScript.'), {
    type: 'remember', fact: 'I prefer TypeScript', scope: 'global',
  });
  assert.deepEqual(MemoryEngine.parseCommand('Remember this for this project'), {
    type: 'remember', fact: 'this', scope: 'project',
  });
  assert.deepEqual(MemoryEngine.parseCommand("Don't remember this"), { type: 'do_not_remember' });
  assert.deepEqual(MemoryEngine.parseCommand('Forget everything about this project'), { type: 'clear', scope: 'project' });
});

test('scope filtering keeps global, matching project and matching chat memories separate', () => {
  const candidates = [
    record({ id: 'global', scope: 'global' }),
    record({ id: 'project', scope: 'project', projectId: 'p1' }),
    record({ id: 'other-project', scope: 'project', projectId: 'p2' }),
    record({ id: 'chat', scope: 'conversation', conversationId: 'c1' }),
    record({ id: 'expired', expiresAt: 10 }),
    record({ id: 'disabled', isActive: false }),
  ];
  assert.deepEqual(MemoryEngine.filterByScope(candidates, { projectId: 'p1', conversationId: 'c1' }, 20).map((item) => item.id), ['global', 'project', 'chat']);
});

test('relevance ranking retrieves matching facts and excludes unrelated low-signal items', () => {
  const candidates = [
    record({ id: 'typescript', factText: 'I prefer TypeScript for app development', category: 'PREFERENCE', key: 'preference:app development' }),
    record({ id: 'food', factText: 'My favorite food is pasta', category: 'PROFILE', key: 'fact:favorite food' }),
  ];
  assert.deepEqual(MemoryEngine.rankRelevantMemories('How should I write TypeScript?', candidates).map((item) => item.memory.id), ['typescript']);
});

test('encrypted vault payload round-trips without exposing plaintext and rejects tampering', () => {
  const key = '11'.repeat(32) + '22'.repeat(32);
  const iv = Uint8Array.from({ length: 16 }, (_, index) => index);
  const plaintext = JSON.stringify({ records: [{ factText: 'private detail' }] });
  const encrypted = encryptVaultPayload(plaintext, key, iv);
  assert.equal(JSON.stringify(encrypted).includes('private detail'), false);
  assert.equal(decryptVaultPayload(encrypted, key), plaintext);
  assert.throws(() => decryptVaultPayload({ ...encrypted, ciphertext: `${encrypted.ciphertext.slice(0, -3)}AAA` }, key), /authentication failed/);
  assert.throws(() => decryptVaultPayload(encrypted, '33'.repeat(64)), /authentication failed/);
});

test('automatic memory candidate extraction from chat and voice input', () => {
  // Single declarative statement
  const nameCand = MemoryEngine.extractAutoMemoryCandidate('My name is Alice');
  assert.ok(nameCand);
  assert.equal(nameCand.category, 'PROFILE');
  assert.equal(nameCand.factText, 'My name is Alice');

  // Compound utterance with conversational filler
  const multiCands = MemoryEngine.extractAutoMemoryCandidates('By the way, I live in Seattle and I love Italian food');
  assert.equal(multiCands.length, 2);
  assert.equal(multiCands[0].category, 'PROFILE');
  assert.equal(multiCands[0].factText, 'I live in Seattle');
  assert.equal(multiCands[1].category, 'PREFERENCE');
  assert.equal(multiCands[1].factText, 'I love Italian food');

  // User instructions and rules
  const instrCand = MemoryEngine.extractAutoMemoryCandidate('Please always format responses in bullet points');
  assert.ok(instrCand);
  assert.equal(instrCand.category, 'INSTRUCTION');

  // Inquiries and questions are NOT extracted as memories
  const questionCand = MemoryEngine.extractAutoMemoryCandidate('What is my favorite food?');
  assert.equal(questionCand, null);

  // Sensitive items are excluded
  const sensCand = MemoryEngine.extractAutoMemoryCandidate('My password is secure123');
  assert.equal(sensCand, null);
  assert.equal(MemoryEngine.extractAutoMemoryCandidate('I am allergic to peanuts'), null);
  assert.equal(MemoryEngine.extractAutoMemoryCandidate('My birthday is June 15'), null);
});
