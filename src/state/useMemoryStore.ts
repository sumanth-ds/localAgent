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
  memories: [
    {
      id: 'mem-1',
      factText: 'User prefers concise, direct answers without pleasantries',
      category: 'user_preference',
      confidence: 0.98,
      accessCount: 12,
      createdAt: Date.now() - 86400000 * 5,
      updatedAt: Date.now() - 86400000 * 5,
    },
    {
      id: 'mem-2',
      factText: 'Office gate access code is 4821',
      category: 'personal_fact',
      confidence: 0.95,
      accessCount: 4,
      createdAt: Date.now() - 86400000 * 2,
      updatedAt: Date.now() - 86400000 * 2,
    },
    {
      id: 'mem-3',
      factText: 'User is allergic to penicillin',
      category: 'personal_fact',
      confidence: 1.0,
      accessCount: 2,
      createdAt: Date.now() - 86400000 * 10,
      updatedAt: Date.now() - 86400000 * 10,
    },
  ],

  addMemory: (factText, category = 'personal_fact') => {
    const newRecord: MemoryRecord = {
      id: `mem-${Date.now()}`,
      factText,
      category,
      confidence: 0.92,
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
