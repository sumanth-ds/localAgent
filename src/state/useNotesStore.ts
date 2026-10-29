import { create } from 'zustand';
import type { NoteItem } from '../types/entities';

interface NotesStore {
  notes: NoteItem[];
  addNote: (title: string, content: string, tags?: string[]) => NoteItem;
  updateNote: (id: string, patch: Partial<NoteItem>) => boolean;
  deleteNote: (id: string) => boolean;
  togglePin: (id: string) => boolean;
  searchNotes: (query: string) => NoteItem[];
  clearAll: () => void;
}

export const useNotesStore = create<NotesStore>((set, get) => ({
  notes: [],

  addNote: (title, content, tags = []) => {
    const newNote: NoteItem = {
      id: `note-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      title: title.trim() || 'Untitled Note',
      content: content.trim(),
      tags,
      isPinned: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    set((state) => ({ notes: [newNote, ...state.notes] }));
    return newNote;
  },

  updateNote: (id, patch) => {
    let found = false;
    set((state) => {
      const updated = state.notes.map((n) => {
        if (n.id === id) {
          found = true;
          return { ...n, ...patch, updatedAt: Date.now() };
        }
        return n;
      });
      return { notes: updated };
    });
    return found;
  },

  deleteNote: (id) => {
    let found = false;
    set((state) => {
      const filtered = state.notes.filter((n) => {
        if (n.id === id) {
          found = true;
          return false;
        }
        return true;
      });
      return { notes: filtered };
    });
    return found;
  },

  togglePin: (id) => {
    let newStatus = false;
    set((state) => {
      const updated = state.notes.map((n) => {
        if (n.id === id) {
          newStatus = !n.isPinned;
          return { ...n, isPinned: newStatus, updatedAt: Date.now() };
        }
        return n;
      });
      // Sort pinned to top
      updated.sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
      return { notes: updated };
    });
    return newStatus;
  },

  searchNotes: (query) => {
    const q = query.toLowerCase().trim();
    if (!q) return get().notes;
    return get().notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
    );
  },

  clearAll: () => set({ notes: [] }),
}));
