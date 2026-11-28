import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryEngine } from '../src/engine/memory/MemoryEngine';
import { ContextManager } from '../src/engine/memory/ContextManager';
import { LocalMemoryRepository } from '../src/engine/memory/LocalMemoryRepository';
import { ConversationIntelligenceEngine } from '../src/engine/conversation/ConversationIntelligenceEngine';
import { decryptVaultPayload, encryptVaultPayload } from '../src/engine/memory/MemoryVaultCipher';
import { hydrateMemoryStore, useMemoryStore } from '../src/state/useMemoryStore';
import { useBiometricAuthStore } from '../src/state/useBiometricAuthStore';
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

test('memory commands support optional "that" and reject conversational questions', () => {
  assert.deepEqual(MemoryEngine.parseCommand('Remember my favorite color is blue.'), {
    type: 'remember',
    fact: 'my favorite color is blue',
    scope: 'global',
  });
  assert.deepEqual(MemoryEngine.parseCommand('Remember that I prefer dark mode.'), {
    type: 'remember',
    fact: 'I prefer dark mode',
    scope: 'global',
  });
  assert.deepEqual(MemoryEngine.parseCommand('Please remember my project uses React Native.'), {
    type: 'remember',
    fact: 'my project uses React Native',
    scope: 'global',
  });
  assert.equal(MemoryEngine.parseCommand('Remember when we talked about React Native?'), null);
  assert.equal(MemoryEngine.parseCommand('Remember what I said?'), null);
});

test('category-aware fallback retrieves high-importance profile/preference/instruction memories without leaking unrelated facts', () => {
  const candidates = [
    record({ id: 'profile', factText: "I'm based in Seattle", category: 'PROFILE', importance: 0.85, confidence: 0.85 }),
    record({ id: 'instruction', factText: 'Always reply concisely', category: 'INSTRUCTION', importance: 0.9, confidence: 0.9 }),
    record({ id: 'unrelated-project', factText: 'Project uses SQLite WAL', category: 'PROJECT', importance: 1.0, confidence: 1.0 }),
    record({ id: 'expired', factText: 'Old preference', category: 'PREFERENCE', importance: 0.95, expiresAt: 10 }),
    record({ id: 'inactive', factText: 'Disabled profile', category: 'PROFILE', importance: 0.95, isActive: false }),
  ];
  const ranked = MemoryEngine.rankRelevantMemories('Where do I live?', candidates, 5);
  assert.deepEqual(ranked.map((r) => r.memory.id), ['instruction', 'profile']);
});

test('ConversationIntelligenceEngine.buildTurnHistory pairs completed turns and supports follow-ups', () => {
  const engine = ConversationIntelligenceEngine.getInstance();
  const baseMessages = [
    { id: 'u1', sender: 'user' as const, text: 'What are the benefits of local AI?' },
    {
      id: 'a1',
      sender: 'assistant' as const,
      text: 'Key benefits include privacy, offline availability, and zero cloud cost.',
    },
  ];

  // Follow-up 1: "Why?" with in-flight user message and empty streaming placeholder
  const whyMessages = [
    ...baseMessages,
    { id: 'u2', sender: 'user' as const, text: 'Why?' },
    { id: 'a2', sender: 'assistant' as const, text: '', isStreaming: true },
  ];
  const whyHistory = ConversationIntelligenceEngine.buildTurnHistory(whyMessages, {
    excludeMessageId: 'u2',
    currentUserText: 'Why?',
  });
  const whyRes = engine.resolveLocally('Why?', whyHistory);
  assert.equal(whyRes.intent, 'ELABORATE_REASON');
  assert.equal(whyRes.requiresClarification, false);
  assert.match(whyRes.resolvedUtterance, /privacy, offline availability/);

  // Follow-up 2: "Make it shorter"
  const shorterRes = engine.resolveLocally('Make it shorter.', whyHistory);
  assert.equal(shorterRes.intent, 'REVISE_CONCISE');
  assert.equal(shorterRes.requiresClarification, false);

  // Follow-up 3: "Continue"
  const continueRes = engine.resolveLocally('Continue', whyHistory);
  assert.equal(continueRes.intent, 'CONTINUE_PREVIOUS');
  assert.equal(continueRes.requiresClarification, false);

  // Follow-up 4: "The second one"
  const secondRes = engine.resolveLocally('Explain the second one', whyHistory);
  assert.equal(secondRes.intent, 'EXPLAIN_PREVIOUS_ITEM');
  assert.equal(secondRes.requiresClarification, false);
  assert.match(secondRes.resolvedUtterance, /offline availability/);

  // Consecutive follow-up after "Why?" completes
  const consecutiveMessages = [
    ...baseMessages,
    { id: 'u2', sender: 'user' as const, text: 'Why?' },
    { id: 'a2', sender: 'assistant' as const, text: 'Because all inference runs on your device NPU.' },
    { id: 'u3', sender: 'user' as const, text: 'Make it shorter' },
    { id: 'a3', sender: 'assistant' as const, text: '', isStreaming: true },
  ];
  const consecutiveHistory = ConversationIntelligenceEngine.buildTurnHistory(consecutiveMessages, {
    excludeMessageId: 'u3',
    currentUserText: 'Make it shorter',
  });
  assert.equal(consecutiveHistory.length, 2);
  const consecutiveRes = engine.resolveLocally('Make it shorter', consecutiveHistory);
  assert.equal(consecutiveRes.intent, 'REVISE_CONCISE');
  assert.match(consecutiveRes.resolvedUtterance, /device NPU/);
});

test('ContextManager.build deduplicates current user turn by ID and rawUserMessage without removing earlier history', () => {
  useMemoryStore.setState({ memories: [], memoryEnabled: true, hydrated: true, storageError: null });
  const messages = [
    { id: 'u1', sender: 'user' as const, text: 'Hello' },
    { id: 'a1', sender: 'assistant' as const, text: 'Hi! How can I help?' },
    { id: 'u2', sender: 'user' as const, text: 'Why?' },
    { id: 'a2', sender: 'assistant' as const, text: '', isStreaming: true },
  ];

  // Rewritten utterance (e.g. from ConversationIntelligenceEngine) with stable ID
  const ctxById = ContextManager.build(
    'Why is that the case regarding: "Hi! How can I help?"?',
    messages,
    'conv_1',
    { currentUserMessageId: 'u2', rawUserMessage: 'Why?' }
  );
  assert.deepEqual(
    ctxById.recentMessages.map((m) => `${m.sender}:${m.text}`),
    ['user:Hello', 'assistant:Hi! How can I help?']
  );

  // Attachment-expanded prompt without ID, falling back to rawUserMessage
  const ctxWithAttachment = ContextManager.build(
    'Summarize this\n\nExtracted text from doc.txt:\nSecret notes',
    [
      { id: 'u0', sender: 'user' as const, text: 'Summarize this' },
      { id: 'a0', sender: 'assistant' as const, text: 'Sure, please share.' },
      { id: 'u1', sender: 'user' as const, text: 'Summarize this' },
    ],
    'conv_1',
    { rawUserMessage: 'Summarize this' }
  );
  assert.deepEqual(
    ctxWithAttachment.recentMessages.map((m) => `${m.sender}:${m.text}`),
    ['user:Summarize this', 'assistant:Sure, please share.']
  );
});

test('hydrateMemoryStore preserves memoryEnabled when locked and re-hydrates after biometric unlock', async () => {
  const originalLoad = LocalMemoryRepository.load;
  const savedRecord = record({ id: 'mem-unlock-1', factText: 'My name is Bob', category: 'PROFILE' });
  let loadCalls = 0;

  LocalMemoryRepository.load = async () => {
    loadCalls += 1;
    if (useBiometricAuthStore.getState().isLocked) {
      return {
        records: [],
        enabled: true,
        error: 'App is locked with biometrics. Authenticate to access memory vault.',
      };
    }
    return { records: [savedRecord], enabled: true };
  };

  try {
    useBiometricAuthStore.setState({ isLocked: true });
    useMemoryStore.setState({ memories: [], memoryEnabled: true, hydrated: false, storageError: null });

    await hydrateMemoryStore();
    assert.equal(useMemoryStore.getState().hydrated, false);
    assert.equal(useMemoryStore.getState().memoryEnabled, true);
    assert.ok(useMemoryStore.getState().storageError);

    // Unlock and trigger concurrent hydrations
    useBiometricAuthStore.setState({ isLocked: false });
    await Promise.all([hydrateMemoryStore(), hydrateMemoryStore()]);

    assert.equal(loadCalls, 1);
    assert.equal(useMemoryStore.getState().hydrated, true);
    assert.equal(useMemoryStore.getState().storageError, null);
    assert.equal(useMemoryStore.getState().memories.length, 1);
    assert.equal(useMemoryStore.getState().memories[0].factText, 'My name is Bob');
  } finally {
    LocalMemoryRepository.load = originalLoad;
  }
});
