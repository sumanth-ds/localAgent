import { create } from 'zustand';
import type { MemoryRecord, MemoryCategory } from '../types/memory';

interface MemoryStore {
  memories: MemoryRecord[];
  addMemory: (factText: string, category?: MemoryCategory) => void;
  deleteMemory: (id: string) => void;
  clearAll: () => void;
  searchMemories: (query: string) => MemoryRecord[];
}

export const useMemoryStore = create<MemoryStore>((set, get) => ({
  memories: [],

  addMemory: (factText, category = 'personal_fact') => {
    const trimmed = factText.trim();
    if (!trimmed) return;

    const newRecord: MemoryRecord = {
      id: `mem-${Date.now()}`,
      factText: trimmed,
      category,
      confidence: 0.95,
      accessCount: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    set((state) => ({ memories: [newRecord, ...state.memories] }));
  },

  deleteMemory: (id) =>
    set((state) => ({ memories: state.memories.filter((m) => m.id !== id) })),

  clearAll: () => set({ memories: [] }),

  searchMemories: (query) => {
    const q = query.toLowerCase().trim();
    if (!q) return get().memories;
    return get().memories.filter(
      (m) => m.factText.toLowerCase().includes(q) || m.category.includes(q)
    );
  },
}));
