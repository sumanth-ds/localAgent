import assert from 'node:assert/strict';
import test from 'node:test';
import CryptoJS from 'crypto-js';
import { AvailableModels } from '../src/constants/ModelCatalog';
import { LITERT_MODEL_CATALOG } from '../src/engine/ai/models/LitertModelCatalog';
import { useModelStore } from '../src/state/useModelStore';
import {
  createSha256Hasher,
  finishSha256,
  formatModelChecksum,
  hasValidGgufMagic,
  matchesExpectedSha256,
  parseModelChecksum,
  updateSha256FromBase64,
} from '../src/engine/ai/ModelFileValidator';

test('model file validation accepts only the GGUF file signature', () => {
  assert.equal(hasValidGgufMagic('GGUF'), true);
  assert.equal(hasValidGgufMagic('gguf'), false);
  assert.equal(hasValidGgufMagic('HTML'), false);
  assert.equal(hasValidGgufMagic(''), false);
});

test('every downloadable model has a pinned SHA-256 checksum', () => {
  assert.equal(AvailableModels.length, 40);
  for (const model of AvailableModels) {
    assert.match(model.sha256, /^[a-f\d]{64}$/i, `${model.id} must have a trusted checksum`);
  }
});

test('model checksums are parsed and compared without accepting malformed hashes', () => {
  const sha256 = '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';
  assert.equal(matchesExpectedSha256(sha256, sha256.toUpperCase()), true);
  assert.equal(matchesExpectedSha256('not-a-checksum', sha256), false);
  assert.equal(
    parseModelChecksum(formatModelChecksum(4, sha256))?.sha256,
    sha256
  );
  assert.equal(parseModelChecksum('4:invalid'), null);
});

test('model checksums persist the file modification time for fast verification', () => {
  const sha256 = '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';
  const parsed = parseModelChecksum(formatModelChecksum(4, sha256, 1_700_000_000_123));
  assert.equal(parsed?.fileSizeBytes, 4);
  assert.equal(parsed?.modificationTime, 1_700_000_000_123);
  assert.equal(parsed?.sha256, sha256);

  // Legacy records without a modification time still parse and are upgraded
  // with the current timestamp when the file size matches.
  const legacy = parseModelChecksum(`4:${sha256}`);
  assert.equal(legacy?.fileSizeBytes, 4);
  assert.equal(legacy?.modificationTime, undefined);
  assert.equal(legacy?.sha256, sha256);
});

test('incremental Base64 SHA-256 matches a known digest across chunk boundaries', () => {
  const hasher = createSha256Hasher();
  assert.equal(updateSha256FromBase64(hasher, 'dGU='), 2);
  assert.equal(updateSha256FromBase64(hasher, 'c3Q='), 2);
  assert.equal(finishSha256(hasher), CryptoJS.SHA256('test').toString());
});

test('ModelCatalog and LITERT_MODEL_CATALOG share identical pinned SHA-256 checksums', () => {
  for (const model of AvailableModels) {
    const litertEntry = LITERT_MODEL_CATALOG.find((entry) => entry.id === model.id);
    assert.ok(litertEntry, `${model.id} must exist in LITERT_MODEL_CATALOG`);
    assert.equal(
      litertEntry.sha256,
      model.sha256,
      `${model.id} SHA-256 mismatch between ModelCatalog and LITERT_MODEL_CATALOG`
    );
  }
  const qwen25 = AvailableModels.find((m) => m.id === 'qwen2.5-1.5b-instruct-litertlm');
  assert.equal(
    qwen25?.sha256,
    'c4a9b7289365ab80fe599b844b77ad253eb3c53fb0e5d963d699146a6f01255e'
  );
});

test('useModelStore defaults activeModelId to a valid catalog model', () => {
  const activeId = useModelStore.getState().activeModelId;
  assert.ok(
    AvailableModels.some((m) => m.id === activeId),
    `Default activeModelId "${activeId}" must exist in AvailableModels`
  );
});
