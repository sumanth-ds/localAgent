import { create } from 'zustand';
import type {
  MeetingNoteMeta,
  NoteCategory,
  NoteChecklistItem,
  NoteItem,
  TaskItem,
  TaskPriority,
} from '../types/entities';

export interface AddNoteOptions {
  id?: string;
  category?: NoteCategory;
  priority?: TaskPriority;
  dueDate?: string;
  isCompleted?: boolean;
  completedAt?: number;
  checklist?: NoteChecklistItem[];
  meetingMeta?: MeetingNoteMeta;
  isPinned?: boolean;
  createdAt?: number;
}

interface NotesStore {
  notes: NoteItem[];
  addNote: (title: string, content: string, tags?: string[], options?: AddNoteOptions) => NoteItem;
  updateNote: (id: string, patch: Partial<NoteItem>) => boolean;
  deleteNote: (id: string) => boolean;
  togglePin: (id: string) => boolean;
  toggleComplete: (id: string) => boolean;
  addChecklistItem: (noteId: string, text: string) => NoteChecklistItem | null;
  toggleChecklistItem: (noteId: string, itemId: string) => boolean;
  searchNotes: (query: string, categoryFilter?: NoteCategory | 'all') => NoteItem[];
  getByCategory: (category: NoteCategory) => NoteItem[];
  getPendingTasks: () => NoteItem[];
  getCompletedTasks: () => NoteItem[];
  migrateLegacyTasks: (tasks: TaskItem[]) => number;
  clearAll: (category?: NoteCategory) => void;
}

function normalizeNoteCategory(note: NoteItem): NoteCategory {
  return note.category || 'note';
}

function createNoteId(category: NoteCategory): string {
  const prefix = category === 'task' ? 'task' : category === 'meeting' ? 'meeting' : 'note';
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export const useNotesStore = create<NotesStore>((set, get) => ({
  notes: [],

  addNote: (title, content, tags = [], options = {}) => {
    const category: NoteCategory = options.category ?? 'note';
    const now = options.createdAt ?? Date.now();
    const defaultTitle =
      category === 'task'
        ? 'Untitled Task'
        : category === 'meeting'
          ? 'Meeting Notes'
          : 'Untitled Note';

    const newNote: NoteItem = {
      id: options.id || createNoteId(category),
      title: title.trim() || defaultTitle,
      content: content.trim(),
      category,
      tags,
      isPinned: options.isPinned ?? false,
      createdAt: now,
      updatedAt: now,
      ...(category === 'task' || options.priority !== undefined
        ? { priority: options.priority ?? 'medium' }
        : {}),
      ...(options.dueDate !== undefined ? { dueDate: options.dueDate } : {}),
      ...(category === 'task' || options.isCompleted !== undefined
        ? { isCompleted: options.isCompleted ?? false }
        : {}),
      ...(options.completedAt !== undefined ? { completedAt: options.completedAt } : {}),
      ...(options.checklist !== undefined ? { checklist: options.checklist } : {}),
      ...(options.meetingMeta !== undefined ? { meetingMeta: options.meetingMeta } : {}),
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
            category: patch.category ?? normalizeNoteCategory(n),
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

  toggleComplete: (id) => {
    let newStatus = false;
    set((state) => {
      const updated = state.notes.map((n) => {
        if (n.id === id) {
          newStatus = !n.isCompleted;
          return {
            ...n,
            isCompleted: newStatus,
            completedAt: newStatus ? Date.now() : undefined,
            updatedAt: Date.now(),
          };
        }
        return n;
      });
      return { notes: updated };
    });
    return newStatus;
  },

  addChecklistItem: (noteId, text) => {
    const trimmed = text.trim();
    if (!trimmed) return null;
    const item: NoteChecklistItem = {
      id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: trimmed,
      isCompleted: false,
    };
    let found = false;
    set((state) => ({
      notes: state.notes.map((n) => {
        if (n.id === noteId) {
          found = true;
          return {
            ...n,
            checklist: [...(n.checklist ?? []), item],
            updatedAt: Date.now(),
          };
        }
        return n;
      }),
    }));
    return found ? item : null;
  },

  toggleChecklistItem: (noteId, itemId) => {
    let newStatus = false;
    set((state) => ({
      notes: state.notes.map((n) => {
        if (n.id === noteId && n.checklist) {
          const nextChecklist = n.checklist.map((c) => {
            if (c.id === itemId) {
              newStatus = !c.isCompleted;
              return { ...c, isCompleted: newStatus };
            }
            return c;
          });
          return {
            ...n,
            checklist: nextChecklist,
            updatedAt: Date.now(),
          };
        }
        return n;
      }),
    }));
    return newStatus;
  },

  searchNotes: (query, categoryFilter = 'all') => {
    const q = query.toLowerCase().trim();
    const base =
      categoryFilter === 'all'
        ? get().notes
        : get().notes.filter((n) => normalizeNoteCategory(n) === categoryFilter);
    if (!q) return base;
    return base.filter((n) => {
      if (n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)) {
        return true;
      }
      if (n.tags.some((t) => t.toLowerCase().includes(q))) {
        return true;
      }
      if (n.checklist?.some((c) => c.text.toLowerCase().includes(q))) {
        return true;
      }
      if (n.meetingMeta?.summary?.toLowerCase().includes(q)) {
        return true;
      }
      if (n.meetingMeta?.decisions.some((d) => d.toLowerCase().includes(q))) {
        return true;
      }
      if (n.meetingMeta?.actionItems.some((a) => a.toLowerCase().includes(q))) {
        return true;
      }
      return false;
    });
  },

  getByCategory: (category) =>
    get().notes.filter((n) => normalizeNoteCategory(n) === category),

  getPendingTasks: () =>
    get().notes.filter((n) => normalizeNoteCategory(n) === 'task' && !n.isCompleted),

  getCompletedTasks: () =>
    get().notes.filter((n) => normalizeNoteCategory(n) === 'task' && Boolean(n.isCompleted)),

  migrateLegacyTasks: (legacyTasks) => {
    if (!legacyTasks.length) return 0;
    const existingIds = new Set(get().notes.map((n) => n.id));
    const toInsert: NoteItem[] = [];
    for (const task of legacyTasks) {
      if (existingIds.has(task.id)) continue;
      toInsert.push({
        id: task.id,
        title: task.title.trim() || 'Untitled Task',
        content: (task.description || '').trim(),
        category: 'task',
        tags: ['task'],
        isPinned: false,
        priority: task.priority || 'medium',
        dueDate: task.dueDate,
        isCompleted: Boolean(task.isCompleted),
        completedAt: task.completedAt,
        createdAt: task.createdAt || Date.now(),
        updatedAt: task.completedAt || task.createdAt || Date.now(),
      });
    }
    if (toInsert.length > 0) {
      set((state) => ({ notes: [...state.notes, ...toInsert] }));
    }
    return toInsert.length;
  },

  clearAll: (category) => {
    if (!category) {
      set({ notes: [] });
      return;
    }
    set((state) => ({
      notes: state.notes.filter((n) => normalizeNoteCategory(n) !== category),
    }));
  },
}));
