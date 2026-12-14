import assert from 'node:assert/strict';
import test from 'node:test';
import { gzipSync } from 'fflate';
import { extractTarGzEntries, sanitizeTarEntryPath } from '../src/engine/ai/TarExtractor';
import { LocalRagEngine, chunkDocumentText } from '../src/engine/documents/LocalRagEngine';
import { PromptBuilder } from '../src/engine/ai/PromptBuilder';
import { LocalSearchIndex } from '../src/engine/storage/LocalSearchIndex';
import { matchRoutineByUtterance } from '../src/engine/agent/RoutineService';
import { generateDailyBriefing } from '../src/engine/agent/DailyBriefingService';
import {
  createEncryptedVaultBackup,
  restoreEncryptedVaultBackup,
} from '../src/engine/storage/VaultBackupService';
import type { VoiceRoutine } from '../src/state/useRoutinesStore';

function buildUstarTar(entries: Array<{ name: string; content: string }>): Uint8Array {
  const blocks: Uint8Array[] = [];
  for (const entry of entries) {
    const data = new TextEncoder().encode(entry.content);
    const header = new Uint8Array(512);
    const nameBytes = new TextEncoder().encode(entry.name);
    header.set(nameBytes.subarray(0, 100), 0);
    const sizeOctal = data.length.toString(8).padStart(11, '0');
    header.set(new TextEncoder().encode(sizeOctal), 124);
    header[156] = '0'.charCodeAt(0);
    blocks.push(header);

    const paddedLen = Math.ceil(data.length / 512) * 512;
    const dataBlock = new Uint8Array(paddedLen);
    dataBlock.set(data, 0);
    blocks.push(dataBlock);
  }
  blocks.push(new Uint8Array(1024));
  const total = blocks.reduce((sum, b) => sum + b.length, 0);
  const tar = new Uint8Array(total);
  let offset = 0;
  for (const b of blocks) {
    tar.set(b, offset);
    offset += b.length;
  }
  return tar;
}

test('TarExtractor: sanitizes traversal paths and extracts tar.gz entries', () => {
  assert.equal(sanitizeTarEntryPath('../etc/passwd'), null);
  assert.equal(sanitizeTarEntryPath('/abs/path.so'), null);
  assert.equal(sanitizeTarEntryPath('./lib/libllama_vulkan.so'), 'lib/libllama_vulkan.so');

  const tar = buildUstarTar([
    { name: 'lib/backend.so', content: 'ELF_MOCK_BINARY' },
    { name: '../evil.so', content: 'BAD' },
  ]);
  const gz = gzipSync(tar);
  const extracted = extractTarGzEntries(gz);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].path, 'lib/backend.so');
  assert.equal(new TextDecoder().decode(extracted[0].data), 'ELF_MOCK_BINARY');
});

test('LocalRagEngine: chunks text, retrieves relevant passages, and injects into PromptBuilder', () => {
  LocalRagEngine.resetForTesting();
  const rag = LocalRagEngine.getInstance();
  const chunks = chunkDocumentText('A'.repeat(1500), 700, 100);
  assert.ok(chunks.length >= 2);

  rag.indexDocument(
    'doc-1',
    'Project Architecture',
    'Kyvanta uses LiteRT-LM and Sherpa-ONNX for 100% offline Android voice inference. Zero cloud egress is guaranteed.'
  );
  rag.indexDocument(
    'doc-2',
    'Grocery List',
    'Buy apples, bananas, oat milk, and sourdough bread from the market.'
  );

  const hits = rag.retrieve('How does Kyvanta run offline voice inference?', 2);
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].chunk.docId, 'doc-1');

  const prompt = PromptBuilder.buildPrompt('Summarize', [], 'No tools are available', [], 'AUTO', [
    hits[0].chunk.text,
  ]);
  assert.ok(prompt.includes('Retrieved local document context'));
  assert.ok(prompt.includes('LiteRT-LM'));
});

test('RoutineService: matches enabled routine by voice trigger phrase', () => {
  const routines: VoiceRoutine[] = [
    {
      id: 'r1',
      name: 'Morning Briefing',
      description: 'Test',
      triggerPhrase: 'good morning',
      enabled: true,
      createdAt: 1,
      steps: [],
    },
    {
      id: 'r2',
      name: 'Disabled Routine',
      description: 'Test',
      triggerPhrase: 'sleep now',
      enabled: false,
      createdAt: 2,
      steps: [],
    },
  ];

  assert.equal(matchRoutineByUtterance('Good morning!', routines)?.id, 'r1');
  assert.equal(matchRoutineByUtterance('sleep now', routines), null);
});

test('DailyBriefingService: generates offline briefing summary', async () => {
  const report = await generateDailyBriefing(Date.now());
  assert.ok(report.greeting.length > 0);
  assert.ok(report.summaryText.includes('Calendar:'));
  assert.ok(report.summaryText.includes('Reminders:'));
});

test('LocalSearchIndex: indexes and searches >10k records quickly', () => {
  const index = new LocalSearchIndex<{ id: string; text: string }>((d) => d.text);
  for (let i = 0; i < 10500; i += 1) {
    index.upsert({
      id: `msg-${i}`,
      text: i === 9876 ? 'Quarterly budget review with finance team' : `Routine log entry number ${i}`,
    });
  }
  assert.equal(index.size(), 10500);
  const results = index.search('quarterly budget', 5);
  assert.equal(results.length, 1);
  assert.equal(results[0].id, 'msg-9876');
});

test('VaultBackupService: encrypts and restores memories & routines with passphrase', async () => {
  const encrypted = await createEncryptedVaultBackup('strong-passphrase-123', {
    memories: [
      {
        id: 'm1',
        factText: 'User prefers dark mode',
        category: 'preference',
        scope: 'global',
        kind: 'preference',
        confidence: 0.95,
        source: 'user',
        createdAt: 1000,
        updatedAt: 1000,
        lastAccessedAt: 1000,
        accessCount: 1,
        isActive: true,
      },
    ],
    routines: [],
  });

  assert.equal(encrypted.format, 'kyvanta-vault-v1');
  const restored = await restoreEncryptedVaultBackup(encrypted, 'strong-passphrase-123');
  assert.equal(restored.memories.length, 1);
  assert.equal(restored.memories[0].factText, 'User prefers dark mode');

  await assert.rejects(() => restoreEncryptedVaultBackup(encrypted, 'wrong-passphrase'));
});
