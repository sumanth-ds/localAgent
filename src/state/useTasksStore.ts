import { create } from 'zustand';
import type { TaskItem, TaskPriority } from '../types/entities';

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

export const useTasksStore = create<TasksStore>((set, get) => ({
  tasks: [],

  addTask: (title, priority = 'medium', dueDate, description) => {
    const newTask: TaskItem = {
      id: `task-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      title: title.trim(),
      description,
      priority,
      dueDate,
      isCompleted: false,
      createdAt: Date.now(),
    };
    set((state) => ({ tasks: [newTask, ...state.tasks] }));
    return newTask;
  },

  toggleComplete: (id) => {
    let newStatus = false;
    set((state) => {
      const updated = state.tasks.map((t) => {
        if (t.id === id) {
          newStatus = !t.isCompleted;
          return {
            ...t,
            isCompleted: newStatus,
            completedAt: newStatus ? Date.now() : undefined,
          };
        }
        return t;
      });
      return { tasks: updated };
    });
    return newStatus;
  },

  updateTask: (id, patch) => {
    let found = false;
    set((state) => {
      const updated = state.tasks.map((t) => {
        if (t.id === id) {
          found = true;
          return { ...t, ...patch };
        }
        return t;
      });
      return { tasks: updated };
    });
    return found;
  },

  deleteTask: (id) => {
    let found = false;
    set((state) => {
      const filtered = state.tasks.filter((t) => {
        if (t.id === id) {
          found = true;
          return false;
        }
        return true;
      });
      return { tasks: filtered };
    });
    return found;
  },

  getPendingTasks: () => get().tasks.filter((t) => !t.isCompleted),
  getCompletedTasks: () => get().tasks.filter((t) => t.isCompleted),

  clearAll: () => set({ tasks: [] }),
}));
