import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseClient } from '../src/engine/storage/DatabaseClient';
import { ExecutionRegistry } from '../src/engine/agent/execution/ExecutionRegistry';
import { CommandInterpreter } from '../src/engine/agent/CommandInterpreter';
import { ConversationTaskManager } from '../src/engine/agent/ConversationTaskManager';
import type { PersistentTaskContext } from '../src/engine/agent/contracts/TaskContext';

function makeYouTubeContext(overrides: Partial<PersistentTaskContext> = {}): PersistentTaskContext {
  const now = Date.now();
  return {
    taskId: 'task-yt-ctx',
    sessionId: 'sess-1',
    status: 'WAITING_FOR_USER_COMMAND',
    currentApp: 'youtube',
    currentPackageName: 'com.google.android.youtube',
    userGoal: 'Watch movie trailers',
    previousCommands: ['Open YouTube', 'Search for recent movie trailers'],
    completedSteps: ['Opened YouTube', 'Searched for recent movie trailers'],
    verifiedResults: ['YouTube opened', 'Search results observed'],
    searchQuery: 'recent movie trailers',
    observedResults: [
      { index: 0, title: 'Trailer 1', nodeId: 'root/0/0', isClickable: true, observedAt: now },
      { index: 1, title: 'Trailer 2', nodeId: 'root/0/1', isClickable: true, observedAt: now },
      { index: 2, title: 'Trailer 3', nodeId: 'root/0/2', isClickable: true, observedAt: now },
    ],
    selectedResultIndex: 0,
    selectedResultTitle: 'Trailer 1',
    targetItemCount: 1,
    playedItemIndices: [0],
    playbackState: 'PLAYING',
    lastObservedScreen: null,
    pendingAction: null,
    interruptedFromTaskId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Phase 2: Command Interpreter & Conversation Task Manager', () => {
  beforeEach(async () => {
    ExecutionRegistry.getInstance().clearForTesting();
    DatabaseClient.resetInstanceForTesting();
    const db = DatabaseClient.getInstance();
    await db.wipeAllData();
    await db.initializeDatabase();
  });

  it('interprets complete multi-step command with target video count', async () => {
    const cmd = await CommandInterpreter.getInstance().interpret(
      'Open YouTube, search for recent movie trailers, and play two videos',
      { localModelAvailable: false }
    );
    assert.equal(cmd.intent, 'MULTI_STEP');
    assert.equal(cmd.targetCount, 2);
    assert.deepEqual(cmd.subCommands, [
      'Open YouTube',
      'search for recent movie trailers',
      'play two videos',
    ]);
  });

  it('classifies NEW_TASK -> CONTINUATION -> MODIFICATION -> CANCELLATION', async () => {
    const manager = ConversationTaskManager.getInstance();
    const registry = ExecutionRegistry.getInstance();

    // 1. Open YouTube -> NEW_TASK
    const step1 = await manager.evaluateCommand('Open YouTube', { localModelAvailable: false });
    assert.equal(step1.disposition, 'NEW_TASK');
    assert.equal(step1.command.intent, 'OPEN_APP');
    assert.equal(step1.command.app, 'youtube');

    // Save active context
    await registry.saveTaskContext(
      makeYouTubeContext({ observedResults: [], selectedResultIndex: null, searchQuery: null })
    );

    // 2. Search for recent movie trailers -> CONTINUATION
    const step2 = await manager.evaluateCommand('Search for recent movie trailers', {
      localModelAvailable: false,
    });
    assert.equal(step2.disposition, 'CONTINUATION');
    assert.equal(step2.command.intent, 'SEARCH');
    assert.equal(step2.command.query, 'recent movie trailers');
    assert.equal(step2.command.app, 'youtube');

    // Update context with observed results
    await registry.saveTaskContext(makeYouTubeContext({ selectedResultIndex: null, playedItemIndices: [] }));

    // 3. Play the first one -> CONTINUATION resolving index 0
    const step3 = await manager.evaluateCommand('Play the first one', { localModelAvailable: false });
    assert.equal(step3.disposition, 'CONTINUATION');
    assert.equal(step3.resolvedIndex, 0);
    assert.equal(step3.resolvedItem?.title, 'Trailer 1');

    // Simulate first video selected
    await registry.saveTaskContext(makeYouTubeContext({ selectedResultIndex: 0 }));

    // 4. Play the next one -> CONTINUATION resolving index 1
    const step4 = await manager.evaluateCommand('Play the next one', { localModelAvailable: false });
    assert.equal(step4.disposition, 'CONTINUATION');
    assert.equal(step4.resolvedIndex, 1);
    assert.equal(step4.resolvedItem?.title, 'Trailer 2');

    // 5. Actually, play the third one -> MODIFICATION resolving index 2
    const step5 = await manager.evaluateCommand('Actually, play the third one', {
      localModelAvailable: false,
    });
    assert.equal(step5.disposition, 'MODIFICATION');
    assert.equal(step5.resolvedIndex, 2);
    assert.equal(step5.resolvedItem?.title, 'Trailer 3');

    // 6. Stop -> CANCELLATION
    const step6 = await manager.evaluateCommand('Stop', { localModelAvailable: false });
    assert.equal(step6.disposition, 'CANCELLATION');
  });

  it('supports CONTEXT_SWITCH to Chrome and RESUME back to YouTube', async () => {
    const manager = ConversationTaskManager.getInstance();
    const registry = ExecutionRegistry.getInstance();

    await registry.saveTaskContext(makeYouTubeContext());

    const switchRes = await manager.evaluateCommand('Open Chrome', { localModelAvailable: false });
    assert.equal(switchRes.disposition, 'CONTEXT_SWITCH');
    assert.equal(switchRes.command.app, 'chrome');

    // Simulate pausing YouTube and opening Chrome
    await registry.saveTaskContext(makeYouTubeContext({ status: 'PAUSED' }));
    await registry.saveTaskContext(
      manager.createNewContext({
        taskId: 'task-chrome-1',
        sessionId: 'sess-1',
        userGoal: 'Open Chrome',
        app: 'chrome',
        interruptedFromTaskId: 'task-yt-ctx',
      })
    );

    const resumeRes = await manager.evaluateCommand('Go back to YouTube', {
      localModelAvailable: false,
    });
    assert.equal(resumeRes.disposition, 'RESUME');
    assert.equal(resumeRes.pausedContext?.taskId, 'task-yt-ctx');
  });

  it('asks for clarification on ambiguous commands or out-of-range ordinals instead of guessing', async () => {
    const manager = ConversationTaskManager.getInstance();
    const registry = ExecutionRegistry.getInstance();

    await registry.saveTaskContext(makeYouTubeContext());

    const ambiguous = await manager.evaluateCommand('Search for another', {
      localModelAvailable: false,
    });
    assert.equal(ambiguous.disposition, 'CLARIFICATION_NEEDED');
    assert.ok(ambiguous.clarificationQuestion);

    const outOfRange = await manager.evaluateCommand('Play the fifth one', {
      localModelAvailable: false,
    });
    assert.equal(outOfRange.disposition, 'CLARIFICATION_NEEDED');
    assert.match(outOfRange.clarificationQuestion || '', /only observed 3 results/i);
  });
});
