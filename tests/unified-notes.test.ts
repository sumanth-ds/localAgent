import test, { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { useNotesStore } from '../src/state/useNotesStore';
import { NotesSkill } from '../src/engine/skills/NotesSkill';
import { NotesTool } from '../src/engine/tools/NotesTool';

describe('Notes System (NotesSkill, NotesTool, useNotesStore)', () => {
  beforeEach(() => {
    useNotesStore.getState().clearAll();
  });

  it('stores, searches, pins, updates, and deletes notes in useNotesStore', () => {
    const store = useNotesStore.getState();

    const note = store.addNote('Idea', 'Local voice pipeline note', ['idea']);
    assert.equal(note.title, 'Idea');
    assert.equal(store.searchNotes('pipeline').length, 1);
    assert.equal(store.searchNotes('nonexistent').length, 0);

    const pinned = store.togglePin(note.id);
    assert.equal(pinned, true);
    assert.equal(useNotesStore.getState().notes[0].isPinned, true);

    const updated = store.updateNote(note.id, { title: 'Updated Idea' });
    assert.equal(updated, true);
    assert.equal(useNotesStore.getState().notes[0].title, 'Updated Idea');

    const deleted = store.deleteNote(note.id);
    assert.equal(deleted, true);
    assert.equal(useNotesStore.getState().notes.length, 0);
  });

  it('provides full skill and tool parity across NotesSkill and NotesTool', async () => {
    const ctx = { sessionId: 'test', timestamp: Date.now(), isConfirmedByUser: true };

    const notesSkill = new NotesSkill();

    const nRes = await notesSkill.execute(
      'create',
      { title: 'Architecture', content: 'Clean layers' },
      ctx
    );
    assert.equal(nRes.success, true);

    const listRes = await notesSkill.execute('list', {}, ctx);
    assert.equal(listRes.success, true);
    assert.equal((listRes.data as unknown[]).length, 1);

    const toolRes = await NotesTool.execute(
      { title: 'Tool Note', content: 'Created via tool' },
      ctx
    );
    assert.equal(toolRes.status, 'success');
    assert.equal(useNotesStore.getState().notes.length, 2);
  });
});
