import { create } from 'zustand';
import type { NoteItem, TaskItem, TaskPriority } from '../types/entities';
import { useNotesStore } from './useNotesStore';

interface TasksStore {
  tasks: TaskItem[];
  addTask: (title: string, priority?: TaskPriority, dueDate?: string, description?: string) => TaskItem;
  toggleComplete: (id: string) => boolean;
  updateTask: (id: string, patch: Partial<TaskItem>) => boolean;
  deleteTask: (id: string) => boolean;
  getPendingTasks: () => TaskItem[];
  getCompletedTasks: () => TaskItem[];
  clearAll: () => void;
}

function noteToTaskItem(note: NoteItem): TaskItem {
  return {
    id: note.id,
    title: note.title,
    description: note.content || undefined,
    priority: note.priority || 'medium',
    dueDate: note.dueDate,
    isCompleted: Boolean(note.isCompleted),
    createdAt: note.createdAt,
    completedAt: note.completedAt,
  };
}

function selectTasksFromNotes(notes: NoteItem[]): TaskItem[] {
  return notes.filter((n) => n.category === 'task').map(noteToTaskItem);
}

/**
 * Backward-compatible facade over `useNotesStore` (`category === 'task'`).
 * All reads and writes are backed by `useNotesStore` as the single source of truth.
 */
export const useTasksStore = create<TasksStore>((_set, get) => ({
  tasks: selectTasksFromNotes(useNotesStore.getState().notes),

  addTask: (title, priority = 'medium', dueDate, description) => {
    const note = useNotesStore.getState().addNote(
      title,
      description || '',
      ['task'],
      {
        category: 'task',
        priority,
        dueDate,
        isCompleted: false,
      }
    );
    return noteToTaskItem(note);
  },

  toggleComplete: (id) => useNotesStore.getState().toggleComplete(id),

  updateTask: (id, patch) => {
    const notePatch: Partial<NoteItem> = {};
    if (patch.title !== undefined) notePatch.title = patch.title;
    if (patch.description !== undefined) notePatch.content = patch.description;
    if (patch.priority !== undefined) notePatch.priority = patch.priority;
    if (patch.dueDate !== undefined) notePatch.dueDate = patch.dueDate;
    if (patch.isCompleted !== undefined) notePatch.isCompleted = patch.isCompleted;
    if (patch.completedAt !== undefined) notePatch.completedAt = patch.completedAt;
    return useNotesStore.getState().updateNote(id, notePatch);
  },

  deleteTask: (id) => useNotesStore.getState().deleteNote(id),

  getPendingTasks: () => get().tasks.filter((t) => !t.isCompleted),
  getCompletedTasks: () => get().tasks.filter((t) => t.isCompleted),

  clearAll: () => {
    useNotesStore.getState().clearAll('task');
  },
}));

// Keep useTasksStore synchronized whenever useNotesStore updates.
useNotesStore.subscribe((state) => {
  useTasksStore.setState({ tasks: selectTasksFromNotes(state.notes) });
});
