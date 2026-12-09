import test, { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseClient } from '../src/engine/storage/DatabaseClient';
import { DatabaseSchema } from '../src/engine/storage/DatabaseSchema';
import { LocalConversationRepository } from '../src/engine/storage/LocalConversationRepository';
import { LocalMemoryRepository } from '../src/engine/memory/LocalMemoryRepository';
import type { ToolInvocationRecord } from '../src/types/tools';
import type { MemoryRecord } from '../src/types/memory';

describe('Database & Storage Architecture (AUDIT-DB-001 - AUDIT-DB-006)', () => {
  beforeEach(async () => {
    const db = DatabaseClient.getInstance();
    await db.wipeAllData();
    await db.initializeDatabase();
  });

  describe('AUDIT-DB-001 & AUDIT-DB-003: Relational Schema & Migration Engine', () => {
    it('initializes schema and records migration version 2', async () => {
      const db = DatabaseClient.getInstance();
      assert.equal(db.isReady(), true);
      assert.equal(db.getSchemaVersion(), DatabaseSchema.SCHEMA_VERSION);
      assert.equal(db.getSchemaVersion(), 2);

      const check = await db.runIntegrityCheck();
      assert.equal(check.ok, true);
      assert.equal(check.issues.length, 0);
    });

    it('validates schema definitions and all 10 required tables and indexes', () => {
      const validation = DatabaseSchema.validateSchema();
      assert.equal(validation.valid, true);
      assert.equal(validation.errors.length, 0);

      const tableNames = DatabaseSchema.TABLES.map((t) => t.name);
      assert.ok(tableNames.includes('schema_migrations'));
      assert.ok(tableNames.includes('sessions'));
      assert.ok(tableNames.includes('conversation_turns'));
      assert.ok(tableNames.includes('messages'));
      assert.ok(tableNames.includes('tool_executions'));
      assert.ok(tableNames.includes('tool_results'));
      assert.ok(tableNames.includes('memory_items'));
      assert.ok(tableNames.includes('session_events'));
      assert.ok(tableNames.includes('agent_tasks'));
      assert.ok(tableNames.includes('task_contexts'));

      assert.equal(DatabaseSchema.INDEXES.length >= 9, true);
    });
  });

  describe('AUDIT-DB-002: Relational CRUD & Foreign Key Cascading', () => {
    it('creates sessions, turns, and messages with parent-child relationships', async () => {
      const db = DatabaseClient.getInstance();
      const sessionId = 'session-test-101';
      const turnId = 'turn-test-101';
      const msgId = 'msg-test-101';

      await db.recordSession(sessionId, 'ACTIVE');
      await db.recordTurn(turnId, sessionId, 'ACTIVE');
      await db.recordMessage(msgId, turnId, 'user', 'What is the local weather?');

      const session = await db.getSession(sessionId);
      assert.ok(session);
      assert.equal(session.sessionId, sessionId);

      const turns = await db.getTurnsForSession(sessionId);
      assert.equal(turns.length, 1);
      assert.equal(turns[0].turnId, turnId);

      const msgs = await db.getMessagesForSession(sessionId);
      assert.equal(msgs.length, 1);
      assert.equal(msgs[0].content, 'What is the local weather?');
    });

    it('enforces foreign key cascading deletion (deleting session deletes turns and messages)', async () => {
      const db = DatabaseClient.getInstance();
      const sessionId = 'session-cascade-1';
      const turnId = 'turn-cascade-1';
      const msg1 = 'msg-c1';
      const msg2 = 'msg-c2';

      await db.recordSession(sessionId);
      await db.recordTurn(turnId, sessionId);
      await db.recordMessage(msg1, turnId, 'user', 'Hello');
      await db.recordMessage(msg2, turnId, 'assistant', 'Hi there');
      await db.recordSessionEvent('evt-1', sessionId, 'START');

      const initialMsgs = await db.getMessagesForSession(sessionId);
      assert.equal(initialMsgs.length, 2);

      // Delete session
      const deleted = await db.deleteSession(sessionId);
      assert.equal(deleted, true);

      // Verify cascading deletion
      assert.equal(await db.getSession(sessionId), null);
      assert.equal(await db.getTurn(turnId), null);
      assert.equal((await db.getMessagesForSession(sessionId)).length, 0);
      assert.equal((await db.getSessionEvents(sessionId)).length, 0);

      const integrity = await db.runIntegrityCheck();
      assert.equal(integrity.ok, true);
    });

    it('logs tool executions and associates tool results', async () => {
      const db = DatabaseClient.getInstance();
      const toolRecord: ToolInvocationRecord = {
        id: 'inv-torch-1',
        toolName: 'toggle_torch',
        parameters: { enabled: true },
        result: { status: 'success', torchEnabled: true },
        status: 'success',
        securityTier: 1,
        executedAt: Date.now(),
      };

      await db.logToolExecution(toolRecord);

      const records = await db.getToolExecutions();
      assert.equal(records.length, 1);
      assert.equal(records[0].toolName, 'toggle_torch');

      const result = await db.getToolResult('inv-torch-1');
      assert.ok(result);
      assert.equal(result.resultStatus, 'success');
      assert.ok(result.resultSummary?.includes('torchEnabled'));
    });
  });

  describe('AUDIT-DB-003: Retention Policy Pruning & Zero Raw Audio Persistence', () => {
    it('enforces zero-day retention for raw audio', () => {
      const policy = DatabaseSchema.RETENTION_POLICIES.RAW_AUDIO;
      assert.equal(policy.retentionDays, 0);
      assert.equal(policy.pruneStrategy, 'NONE');
    });

    it('prunes tool executions older than 7 days and session events older than 14 days', async () => {
      const db = DatabaseClient.getInstance();
      const now = Date.now();
      const eightDaysAgo = now - 8 * 24 * 60 * 60 * 1000;
      const threeDaysAgo = now - 3 * 24 * 60 * 60 * 1000;
      const sixteenDaysAgo = now - 16 * 24 * 60 * 60 * 1000;
      const fiveDaysAgo = now - 5 * 24 * 60 * 60 * 1000;

      // Old tool execution (> 7 days)
      await db.logToolExecution({
        id: 'inv-old',
        toolName: 'old_tool',
        parameters: {},
        result: { status: 'success' },
        status: 'success',
        securityTier: 1,
        executedAt: eightDaysAgo,
      });

      // Recent tool execution (< 7 days)
      await db.logToolExecution({
        id: 'inv-recent',
        toolName: 'recent_tool',
        parameters: {},
        result: { status: 'success' },
        status: 'success',
        securityTier: 1,
        executedAt: threeDaysAgo,
      });

      // Old session event (> 14 days)
      await db.recordSessionEvent('evt-old', 'sess-1', 'DIAGNOSTIC_ERR');
      // Hack timestamp to 16 days ago
      (db as any).sessionEvents.get('evt-old').createdAt = sixteenDaysAgo;

      // Recent session event (< 14 days)
      await db.recordSessionEvent('evt-recent', 'sess-1', 'DIAGNOSTIC_OK');
      (db as any).sessionEvents.get('evt-recent').createdAt = fiveDaysAgo;

      // Run pruning
      const pruneResult = await db.pruneExpiredLogs(now);
      assert.equal(pruneResult.prunedToolExecutions, 1);
      assert.equal(pruneResult.prunedEvents, 1);

      // Verify remaining records
      const remainingTools = await db.getToolExecutions();
      assert.equal(remainingTools.length, 1);
      assert.equal(remainingTools[0].id, 'inv-recent');

      const remainingEvents = await db.getSessionEvents('sess-1');
      assert.equal(remainingEvents.length, 1);
      assert.equal(remainingEvents[0].eventId, 'evt-recent');
    });
  });

  describe('AUDIT-DB-005: ACID Transactions & Crash-Consistent WAL', () => {
    it('commits transaction and makes mutations persistent', async () => {
      const db = DatabaseClient.getInstance();
      const txId = db.beginTransaction();
      assert.equal(db.inTransaction(), true);

      await db.recordSession('session-tx-commit');
      await db.recordTurn('turn-tx-commit', 'session-tx-commit');
      await db.recordMessage('msg-tx-commit', 'turn-tx-commit', 'user', 'Transaction test');

      // Before commit, maps do not yet reflect staged operations
      assert.equal(await db.getSession('session-tx-commit'), null);

      await db.commitTransaction(txId);
      assert.equal(db.inTransaction(), false);

      // After commit, operations are visible
      assert.ok(await db.getSession('session-tx-commit'));
      assert.ok(await db.getMessage('msg-tx-commit'));
    });

    it('rolls back transaction cleanly without modifying database state', async () => {
      const db = DatabaseClient.getInstance();
      const txId = db.beginTransaction();

      await db.recordSession('session-tx-rollback');
      await db.recordTurn('turn-tx-rollback', 'session-tx-rollback');

      await db.rollbackTransaction(txId);
      assert.equal(db.inTransaction(), false);

      // Verify nothing was written
      assert.equal(await db.getSession('session-tx-rollback'), null);
      assert.equal(await db.getTurn('turn-tx-rollback'), null);
    });
  });

  describe('AUDIT-DB-004: Memory & Conversation Repository Dual-Sync and Recovery', () => {
    it('persists memory records to relational database and supports keyword search', async () => {
      const db = DatabaseClient.getInstance();
      const memory: MemoryRecord = {
        id: 'mem-db-1',
        category: 'PREFERENCE',
        factText: 'User prefers dark mode and concise summaries',
        scope: 'global',
        confidence: 0.95,
        importance: 0.8,
        source: 'explicit_user',
        lifetime: 'permanent',
        accessCount: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        isActive: true,
      };

      await db.saveMemory(memory);

      const retrieved = await db.getMemory('mem-db-1');
      assert.ok(retrieved);
      assert.equal(retrieved.factText, memory.factText);

      const searchResults = await db.searchMemories('concise');
      assert.equal(searchResults.length, 1);
      assert.equal(searchResults[0].id, 'mem-db-1');

      // Soft delete
      await db.deleteMemory('mem-db-1');
      const allActive = await db.getAllMemories();
      assert.equal(allActive.length, 0);
    });

    it('LocalConversationRepository saves atomically and synchronizes to database', async () => {
      const convId = 'conv-repo-test-1';
      const msgId = 'msg-repo-test-1';

      await LocalConversationRepository.save({
        conversations: [
          {
            id: convId,
            title: 'Test Conversation',
            lastMessageSnippet: 'Hello from repo test',
            updatedAt: Date.now(),
            messages: [
              {
                id: msgId,
                sender: 'user',
                text: 'Hello from repo test',
                timestamp: '10:00 AM',
              },
            ],
          },
        ],
        activeConversationId: convId,
      });

      // Verify relational DatabaseClient received the sync
      const db = DatabaseClient.getInstance();
      const session = await db.getSession(convId);
      assert.ok(session);

      const msgs = await db.getMessagesForSession(convId);
      assert.equal(msgs.length, 1);
      assert.equal(msgs[0].content, 'Hello from repo test');
    });
  });
});
