import { create } from 'zustand';
import type { NoteItem } from '../types/entities';

export interface AddNoteOptions {
  id?: string;
  isPinned?: boolean;
  createdAt?: number;
}

interface NotesStore {
  notes: NoteItem[];
  addNote: (title: string, content: string, tags?: string[], options?: AddNoteOptions) => NoteItem;
  updateNote: (id: string, patch: Partial<NoteItem>) => boolean;
  deleteNote: (id: string) => boolean;
  togglePin: (id: string) => boolean;
  searchNotes: (query: string) => NoteItem[];
  clearAll: () => void;
}

function createNoteId(): string {
  return `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export const useNotesStore = create<NotesStore>((set, get) => ({
  notes: [],

  addNote: (title, content, tags = [], options = {}) => {
    const now = options.createdAt ?? Date.now();
    const newNote: NoteItem = {
      id: options.id || createNoteId(),
      title: title.trim() || 'Untitled Note',
      content: content.trim(),
      tags,
      isPinned: options.isPinned ?? false,
      createdAt: now,
      updatedAt: now,
    };

    set((state) => {
      const next = [newNote, ...state.notes];
      next.sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
      return { notes: next };
    });
    return newNote;
  },

  updateNote: (id, patch) => {
    let found = false;
    set((state) => {
      const updated = state.notes.map((n) => {
        if (n.id === id) {
          found = true;
          return {
            ...n,
            ...patch,
            updatedAt: Date.now(),
          };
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
      updated.sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
      return { notes: updated };
    });
    return newStatus;
  },

  searchNotes: (query) => {
    const q = query.toLowerCase().trim();
    const base = get().notes;
    if (!q) return base;
    return base.filter((n) => {
      if (n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)) {
        return true;
      }
      if (n.tags.some((t) => t.toLowerCase().includes(q))) {
        return true;
      }
      return false;
    });
  },

  clearAll: () => {
    set({ notes: [] });
  },
}));
