import test, { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { useNotesStore } from '../src/state/useNotesStore';
import { useTasksStore } from '../src/state/useTasksStore';
import { NotesSkill } from '../src/engine/skills/NotesSkill';
import { TasksSkill } from '../src/engine/skills/TasksSkill';
import { MeetingNotesSkill } from '../src/engine/skills/MeetingNotesSkill';
import { NotesTool } from '../src/engine/tools/NotesTool';

describe('Unified Notes System (Notes, Tasks, Meeting Notes)', () => {
  beforeEach(() => {
    useNotesStore.getState().clearAll();
  });

  it('stores notes, tasks, and meeting notes in unified useNotesStore with category filtering', () => {
    const store = useNotesStore.getState();

    const note = store.addNote('Idea', 'Local voice pipeline note', ['idea']);
    const task = store.addNote('Ship UI', 'Finish unified notes view', ['work'], {
      category: 'task',
      priority: 'high',
      dueDate: 'Tomorrow',
    });
    const meeting = store.addNote('Weekly Sync', 'Discussed roadmap', ['meeting'], {
      category: 'meeting',
      checklist: [{ id: 'c1', text: 'Send recap', isCompleted: false }],
    });

    assert.equal(note.category, 'note');
    assert.equal(task.category, 'task');
    assert.equal(meeting.category, 'meeting');

    assert.equal(store.getByCategory('note').length, 1);
    assert.equal(store.getByCategory('task').length, 1);
    assert.equal(store.getByCategory('meeting').length, 1);
    assert.equal(store.searchNotes('roadmap', 'meeting').length, 1);
    assert.equal(store.searchNotes('roadmap', 'task').length, 0);
  });

  it('supports task completion, checklist toggling, and legacy task migration idempotently', () => {
    const store = useNotesStore.getState();

    const migratedCount1 = store.migrateLegacyTasks([
      {
        id: 'legacy-1',
        title: 'Legacy Task',
        description: 'Migrated from old store',
        priority: 'urgent',
        isCompleted: false,
        createdAt: 1000,
      },
    ]);
    const migratedCount2 = store.migrateLegacyTasks([
      {
        id: 'legacy-1',
        title: 'Legacy Task',
        priority: 'urgent',
        isCompleted: false,
        createdAt: 1000,
      },
    ]);

    assert.equal(migratedCount1, 1);
    assert.equal(migratedCount2, 0);
    assert.equal(store.getPendingTasks().length, 1);

    const done = store.toggleComplete('legacy-1');
    assert.equal(done, true);
    assert.equal(store.getCompletedTasks().length, 1);
    assert.equal(store.getPendingTasks().length, 0);

    const note = store.addNote('Sprint Plan', 'Checklist test', [], { category: 'meeting' });
    const chk = store.addChecklistItem(note.id, 'Verify tests');
    assert.ok(chk);
    const chkDone = store.toggleChecklistItem(note.id, chk.id);
    assert.equal(chkDone, true);
    const updated = useNotesStore.getState().notes.find((n) => n.id === note.id);
    assert.equal(updated?.checklist?.[0].isCompleted, true);
  });

  it('keeps useTasksStore synchronized as a backward-compatible facade over useNotesStore', () => {
    const task = useTasksStore.getState().addTask('Buy batteries', 'high', 'Today');
    assert.equal(useTasksStore.getState().tasks.length, 1);
    assert.equal(useNotesStore.getState().getByCategory('task').length, 1);
    assert.equal(useNotesStore.getState().getByCategory('task')[0].id, task.id);

    useNotesStore.getState().toggleComplete(task.id);
    assert.equal(useTasksStore.getState().getCompletedTasks().length, 1);
    assert.equal(useTasksStore.getState().getPendingTasks().length, 0);

    useTasksStore.getState().clearAll();
    assert.equal(useTasksStore.getState().tasks.length, 0);
    assert.equal(useNotesStore.getState().getByCategory('task').length, 0);
  });

  it('provides full skill and tool parity across NotesSkill, TasksSkill, MeetingNotesSkill, and NotesTool', async () => {
    const ctx = { sessionId: 'test', timestamp: Date.now(), isConfirmedByUser: true };

    const notesSkill = new NotesSkill();
    const tasksSkill = new TasksSkill();
    const meetingSkill = new MeetingNotesSkill();

    const nRes = await notesSkill.execute(
      'create',
      { title: 'Architecture', content: 'Clean layers', category: 'note' },
      ctx
    );
    assert.equal(nRes.success, true);

    const tRes = await tasksSkill.execute(
      'create',
      { title: 'Run typecheck', priority: 'high' },
      ctx
    );
    assert.equal(tRes.success, true);

    const mRes = await meetingSkill.execute(
      'structure',
      {
        title: 'Design Review',
        transcript: 'Reviewed UI tokens.\nDecision: Use DesignTokens\nAction item: Update tests',
        autoCreateTasks: true,
      },
      ctx
    );
    assert.equal(mRes.success, true);
    assert.ok(useNotesStore.getState().getByCategory('meeting').length >= 1);
    assert.ok(useNotesStore.getState().getByCategory('task').length >= 2);

    const toolRes = await NotesTool.execute(
      { title: 'Tool Note', content: 'Created via tool', category: 'note' },
      ctx
    );
    assert.equal(toolRes.status, 'success');
    assert.equal(toolRes.category, 'note');
  });
});
