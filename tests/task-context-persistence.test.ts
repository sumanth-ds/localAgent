import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as FileSystem from 'expo-file-system/legacy';
import { DatabaseClient } from '../src/engine/storage/DatabaseClient';
import { DatabaseSchema } from '../src/engine/storage/DatabaseSchema';
import { ExecutionRegistry } from '../src/engine/agent/execution/ExecutionRegistry';
import type { PersistentTaskContext } from '../src/engine/agent/contracts/TaskContext';
import type { AgentTask } from '../src/engine/agent/contracts/AgentTask';

describe('Phase 1: Persistent Task Context & Schema V2 Migration', () => {
  beforeEach(async () => {
    ExecutionRegistry.getInstance().clearForTesting();
    DatabaseClient.resetInstanceForTesting();
    const db = DatabaseClient.getInstance();
    await db.wipeAllData();
    await db.initializeDatabase();
  });

  it('migrates an existing v1 snapshot to v2 without losing v1 records', async () => {
    const dbPath = `${FileSystem.documentDirectory}local-database-v1.json`;
    const v1Snapshot = {
      version: 1,
      schemaMigrations: [{ version: 1, appliedAt: 1700000000000 }],
      sessions: [{ sessionId: 'v1-sess', createdAt: 1700000000000, endedAt: null, status: 'ACTIVE' }],
      conversationTurns: [],
      messages: [],
      toolExecutions: [],
      toolResults: [],
      memoryItems: [],
      sessionEvents: [],
      updatedAt: 1700000000000,
    };
    await FileSystem.writeAsStringAsync(dbPath, JSON.stringify(v1Snapshot));

    DatabaseClient.resetInstanceForTesting();
    const db = DatabaseClient.getInstance();
    await db.initializeDatabase();

    assert.equal(db.getSchemaVersion(), DatabaseSchema.SCHEMA_VERSION);
    assert.equal(db.getSchemaVersion(), 2);
    const v1Session = await db.getSession('v1-sess');
    assert.ok(v1Session);
    assert.equal(v1Session.sessionId, 'v1-sess');
  });

  it('persists and restores PersistentTaskContext independently of voice session timeouts', async () => {
    const db = DatabaseClient.getInstance();
    const ctx: PersistentTaskContext = {
      taskId: 'task-yt-1',
      sessionId: 'sess-1',
      status: 'WAITING_FOR_USER_COMMAND',
      currentApp: 'youtube',
      currentPackageName: 'com.google.android.youtube',
      userGoal: 'Search for recent movie trailers and play one',
      previousCommands: ['Open YouTube', 'Search for recent movie trailers'],
      completedSteps: ['Opened YouTube', 'Searched for recent movie trailers'],
      verifiedResults: ['YouTube opened', 'Search results observed'],
      searchQuery: 'recent movie trailers',
      observedResults: [
        {
          index: 0,
          title: 'Dune: Part Three Official Trailer',
          nodeId: 'root/0/1/0',
          isClickable: true,
          observedAt: 1700000001000,
        },
        {
          index: 1,
          title: 'Spider-Man Teaser Trailer',
          nodeId: 'root/0/1/1',
          isClickable: true,
          observedAt: 1700000001000,
        },
      ],
      selectedResultIndex: null,
      selectedResultTitle: null,
      targetItemCount: 1,
      playedItemIndices: [],
      playbackState: 'IDLE',
      lastObservedScreen: {
        packageName: 'com.google.android.youtube',
        screenType: 'SEARCH_RESULTS',
        observedAt: 1700000001000,
        itemCount: 2,
      },
      pendingAction: null,
      interruptedFromTaskId: null,
      createdAt: 1700000000000,
      updatedAt: 1700000001000,
    };

    await db.saveTaskContext(ctx);
    await db.checkpoint();

    // Simulate Activity recreation / process restart
    DatabaseClient.resetInstanceForTesting();
    ExecutionRegistry.getInstance().clearForTesting();

    const restoredDb = DatabaseClient.getInstance();
    await restoredDb.initializeDatabase();
    const restored = await restoredDb.getActiveTaskContext();

    assert.ok(restored);
    assert.equal(restored.taskId, 'task-yt-1');
    assert.equal(restored.status, 'WAITING_FOR_USER_COMMAND');
    assert.equal(restored.currentApp, 'youtube');
    assert.equal(restored.searchQuery, 'recent movie trailers');
    assert.equal(restored.observedResults.length, 2);
    assert.equal(restored.observedResults[0].title, 'Dune: Part Three Official Trailer');

    const hydratedActive = await ExecutionRegistry.getInstance().getActiveTaskContext();
    assert.ok(hydratedActive);
    assert.equal(hydratedActive.taskId, 'task-yt-1');
  });

  it('persists paused tasks and AgentTasks in ExecutionRegistry', async () => {
    const registry = ExecutionRegistry.getInstance();
    const task: AgentTask = {
      taskId: 'task-paused-1',
      requestId: 'req-p1',
      sessionId: 'sess-p1',
      utteranceId: 'utt-p1',
      source: 'in_app_voice',
      transcript: 'Open YouTube',
      status: 'PAUSED',
      steps: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await registry.saveAndFlush(task);
    await registry.saveTaskContext({
      taskId: 'task-paused-1',
      sessionId: 'sess-p1',
      status: 'PAUSED',
      currentApp: 'youtube',
      currentPackageName: 'com.google.android.youtube',
      userGoal: 'Open YouTube',
      previousCommands: ['Open YouTube'],
      completedSteps: ['Opened YouTube'],
      verifiedResults: ['YouTube foregrounded'],
      searchQuery: null,
      observedResults: [],
      selectedResultIndex: null,
      selectedResultTitle: null,
      targetItemCount: 1,
      playedItemIndices: [],
      playbackState: 'IDLE',
      lastObservedScreen: null,
      pendingAction: null,
      interruptedFromTaskId: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    ExecutionRegistry.getInstance().clearForTesting();
    await ExecutionRegistry.getInstance().hydrateFromDatabase();

    const restoredTask = ExecutionRegistry.getInstance().get('task-paused-1');
    assert.ok(restoredTask);
    assert.equal(restoredTask.status, 'PAUSED');

    const pausedCtx = await ExecutionRegistry.getInstance().getLatestPausedTaskContext();
    assert.ok(pausedCtx);
    assert.equal(pausedCtx.taskId, 'task-paused-1');
  });
});
