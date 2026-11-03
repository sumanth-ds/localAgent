import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TurnCoordinator } from '../src/engine/voice/TurnCoordinator';
import { DatabaseSchema } from '../src/engine/storage/DatabaseSchema';
import { LocalDiagnosticsManager } from '../src/engine/privacy/LocalDiagnosticsManager';
import { ModelLifecycleManager } from '../src/engine/ai/ModelLifecycleManager';
import { ModelIntegrityVerifier } from '../src/engine/ai/ModelIntegrityVerifier';
import { CURRENT_BRIDGE_SCHEMA_VERSION, DeviceActionRequest, DeviceActionResponse } from '../src/types/bridgeContracts';

describe('Production Architecture Audit Reliability Matrix (ARC-001 - ARC-015)', () => {

  describe('ARC-008: Turn Identity & Cancellation Propagation', () => {
    it('generates unique turn IDs and tracks active turn state', () => {
      const coordinator = TurnCoordinator.getInstance();
      coordinator.clear();

      const turn1 = coordinator.startNewTurn('session-alpha');
      assert.ok(turn1.turnId.startsWith('turn-'));
      assert.equal(turn1.sessionId, 'session-alpha');
      assert.equal(coordinator.isTurnActive(turn1.turnId), true);
    });

    it('rejects late asynchronous results when a turn is cancelled or superseded', () => {
      const coordinator = TurnCoordinator.getInstance();
      coordinator.clear();

      const turn1 = coordinator.startNewTurn('session-beta');
      assert.equal(coordinator.validateAsyncResult(turn1.turnId), true);

      // User interrupts -> new turn begins
      const turn2 = coordinator.startNewTurn('session-beta');

      // Late result arrives from turn1
      assert.equal(coordinator.validateAsyncResult(turn1.turnId), false);
      // Valid result arrives for turn2
      assert.equal(coordinator.validateAsyncResult(turn2.turnId), true);
    });

    it('cancels the current turn on explicit user interruption', () => {
      const coordinator = TurnCoordinator.getInstance();
      coordinator.clear();

      const turn = coordinator.startNewTurn('session-gamma');
      assert.equal(coordinator.isTurnActive(turn.turnId), true);

      const cancelled = coordinator.cancelCurrentTurn('User spoke stop');
      assert.equal(cancelled, true);
      assert.equal(coordinator.isTurnActive(turn.turnId), false);
      assert.equal(coordinator.validateAsyncResult(turn.turnId), false);
    });
  });

  describe('ARC-011, SEC-002, SEC-007: Database Architecture & Data Retention Policies', () => {
    it('defines all 7 logical tables required for conversation and automation', () => {
      const tableNames = DatabaseSchema.TABLES.map((t) => t.name);
      assert.ok(tableNames.includes('sessions'));
      assert.ok(tableNames.includes('conversation_turns'));
      assert.ok(tableNames.includes('messages'));
      assert.ok(tableNames.includes('tool_executions'));
      assert.ok(tableNames.includes('tool_results'));
      assert.ok(tableNames.includes('memory_items'));
      assert.ok(tableNames.includes('session_events'));
    });

    it('enforces 0-day retention for raw audio (transient RAM only)', () => {
      const rawAudioPolicy = DatabaseSchema.RETENTION_POLICIES.RAW_AUDIO;
      assert.equal(rawAudioPolicy.retentionDays, 0);
      assert.equal(rawAudioPolicy.category, 'RAW_AUDIO');
    });

    it('generates prune SQL that expires automation logs after 7 days and diagnostics after 14 days', () => {
      const testNow = 1700000000000;
      const pruneSql = DatabaseSchema.getPruneSql(testNow);

      assert.equal(pruneSql.length, 3);
      assert.ok(pruneSql[0].includes('DELETE FROM tool_results'));
      assert.ok(pruneSql[1].includes('DELETE FROM tool_executions'));
      assert.ok(pruneSql[2].includes('DELETE FROM session_events'));

      const expectedAutoCutoff = testNow - 7 * 24 * 60 * 60 * 1000;
      assert.ok(pruneSql[1].includes(expectedAutoCutoff.toString()));
    });
  });

  describe('ARC-012: Local Structured Observability & PII Redaction', () => {
    it('logs structured events and automatically redacts PII in metadata', () => {
      const diagnostics = LocalDiagnosticsManager.getInstance();
      diagnostics.clear();

      const event = diagnostics.logEvent({
        sessionId: 'session-diag-1',
        turnId: 'turn-diag-1',
        component: 'STT',
        eventType: 'TRANSCRIPTION_COMPLETED',
        durationMs: 320,
        metadata: {
          transcript: 'Call John Doe at 555-1234',
          audioSampleRate: 16000,
          confidence: 0.94,
        },
      });

      assert.equal(event.component, 'STT');
      assert.equal(event.durationMs, 320);
      // PII must be redacted
      assert.equal(event.metadata?.transcript, '[REDACTED_PII]');
      // Non-PII must be preserved
      assert.equal(event.metadata?.audioSampleRate, 16000);
      assert.equal(event.metadata?.confidence, 0.94);
    });
  });

  describe('ARC-013: Versioned Bridge Contracts', () => {
    it('enforces schemaVersion: 1 and valid structure for action requests and responses', () => {
      const request: DeviceActionRequest = {
        schemaVersion: CURRENT_BRIDGE_SCHEMA_VERSION,
        sessionId: 'session-br-1',
        turnId: 'turn-br-1',
        transactionId: 'tx-br-1',
        action: 'OPEN_APP',
        target: 'Camera',
        parameters: {},
        timeoutMs: 3000,
      };

      assert.equal(request.schemaVersion, 1);
      assert.equal(request.action, 'OPEN_APP');

      const response: DeviceActionResponse = {
        schemaVersion: CURRENT_BRIDGE_SCHEMA_VERSION,
        transactionId: 'tx-br-1',
        status: 'SUCCEEDED',
        resultData: { packageName: 'com.android.camera' },
      };

      assert.equal(response.schemaVersion, 1);
      assert.equal(response.status, 'SUCCEEDED');
    });
  });

  describe('ARC-010 & ARC-007: Resource Budgeting & Model Lifecycle Manager', () => {
    it('enforces memory budgets and tracks active memory usage', () => {
      const manager = new ModelLifecycleManager(2500); // 2.5 GB max
      assert.equal(manager.getTotalMemoryUsedMb(), 0);

      // Load STT model (300 MB)
      const sttLoaded = manager.registerLoadedModel('sherpa-zipformer', 'STT', 300);
      assert.equal(sttLoaded, true);
      assert.equal(manager.getTotalMemoryUsedMb(), 300);

      // Load LLM model (1500 MB)
      const llmLoaded = manager.registerLoadedModel('qwen-0.6b', 'LLM', 1500);
      assert.equal(llmLoaded, true);
      assert.equal(manager.getTotalMemoryUsedMb(), 1800);

      // Try loading another huge model (1000 MB) exceeding 2500 MB limit
      assert.equal(manager.canLoadModel(1000), false);
    });

    it('evicts non-critical models under critical thermal throttling', () => {
      const manager = new ModelLifecycleManager(2500);
      manager.registerLoadedModel('sherpa-stt', 'STT', 300);
      manager.registerLoadedModel('qwen-llm', 'LLM', 1500);

      assert.equal(manager.getLoadedModels().length, 2);

      // Trigger critical thermal state
      manager.setThermalState('CRITICAL');

      // Heavy LLM should be evicted, STT preserved
      const remaining = manager.getLoadedModels();
      assert.equal(remaining.length, 1);
      assert.equal(remaining[0].type, 'STT');
    });
  });

  describe('SEC-003: Model Integrity & Manifest Validation', () => {
    it('validates correct SHA-256 hashes and rejects tampered files', () => {
      const expected = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
      const actualValid = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
      const actualTampered = 'bad0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

      assert.equal(ModelIntegrityVerifier.verifyFileHash(actualValid, expected), true);
      assert.equal(ModelIntegrityVerifier.verifyFileHash(actualTampered, expected), false);
    });

    it('validates manifest entry metadata', () => {
      const validEntry = {
        modelId: 'qwen3-0.6b-q4',
        version: '1.0.0',
        expectedSha256: 'a'.repeat(64),
        expectedSizeBytes: 350000000,
        format: 'GGUF' as const,
      };

      const result = ModelIntegrityVerifier.validateManifestEntry(validEntry);
      assert.equal(result.valid, true);

      const invalidEntry = {
        modelId: '',
        version: '1.0.0',
        expectedSha256: 'short-hash',
        expectedSizeBytes: 0,
        format: 'GGUF' as const,
      };
      const invalidResult = ModelIntegrityVerifier.validateManifestEntry(invalidEntry);
      assert.equal(invalidResult.valid, false);
    });
  });
});
