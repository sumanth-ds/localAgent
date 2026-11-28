import { create } from 'zustand';
import type { MemoryCategory, MemoryRecord, MemoryScope, MemoryLifetime, MemoryKind, MemoryRetrievalDiagnostic } from '../types/memory';
import { LocalMemoryRepository } from '../engine/memory/LocalMemoryRepository';
import { MemoryEngine } from '../engine/memory/MemoryEngine';
import { useBiometricAuthStore } from './useBiometricAuthStore';

export interface AddMemoryOptions {
  scope?: MemoryScope;
  projectId?: string;
  conversationId?: string;
  category?: MemoryCategory;
  kind?: MemoryKind;
  key?: string;
  confidence?: number;
  importance?: number;
  source?: MemoryRecord['source'];
  lifetime?: MemoryLifetime;
  expiresAt?: number;
}

export interface MemoryRequestDiagnostics {
  conversationId: string | null;
  messagesAvailable: number;
  messagesRetrieved: number;
  candidatesConsidered: number;
  memoriesRetrieved: number;
  memoriesInjected: number;
  memoriesIgnored: number;
  memoriesSaved: number;
  contextItemsInjected: number;
  retrievalLatencyMs: number;
}

interface MemoryStore {
  memories: MemoryRecord[];
  memoryEnabled: boolean;
  hydrated: boolean;
  storageError: string | null;
  lastRetrievalDiagnostics: MemoryRetrievalDiagnostic[];
  lastRetrievalQuery: string;
  lastRequestDiagnostics: MemoryRequestDiagnostics;
  addMemory: (factText: string, category?: MemoryCategory | string, options?: AddMemoryOptions) => MemoryRecord | undefined;
  updateMemory: (id: string, patch: Partial<Pick<MemoryRecord, 'factText' | 'category' | 'importance' | 'lifetime' | 'expiresAt'>>) => void;
  deleteMemory: (id: string) => Promise<void>;
  deleteMemories: (ids: string[]) => Promise<void>;
  disableMemory: (id: string) => void;
  enableMemory: (id: string) => void;
  setMemoryEnabled: (enabled: boolean) => void;
  clearAll: (scope?: MemoryScope) => Promise<void>;
  searchMemories: (query: string, scope?: MemoryScope) => MemoryRecord[];
  getRelevantMemories: (query: string, context: { projectId?: string; conversationId?: string }, limit?: number) => MemoryRecord[];
  recordMemoryUse: (ids: string[]) => void;
  recordContextBuild: (conversationId: string | null, messagesAvailable: number, messagesRetrieved: number) => void;
  recordAutomaticMemoryOutcome: (candidates: number, saved: number) => void;
}

const legacyCategoryMap: Record<string, MemoryCategory> = {
  user_preference: 'PREFERENCE', personal_fact: 'IMPORTANT_FACT', contact_note: 'CONTACT',
  work_task: 'PROJECT', general_context: 'KNOWLEDGE',
};

const persist = (memories: MemoryRecord[], enabled: boolean) => {
  void LocalMemoryRepository.save(memories, enabled).then(
    () => useMemoryStore.setState({ storageError: null }),
    () => useMemoryStore.setState({ storageError: 'Could not save encrypted memory to this device.' }),
  );
};

export const useMemoryStore = create<MemoryStore>((set, get) => ({
  memories: [],
  memoryEnabled: true,
  hydrated: false,
  storageError: null,
  lastRetrievalDiagnostics: [],
  lastRetrievalQuery: '',
  lastRequestDiagnostics: {
    conversationId: null,
    messagesAvailable: 0,
    messagesRetrieved: 0,
    candidatesConsidered: 0,
    memoriesRetrieved: 0,
    memoriesInjected: 0,
    memoriesIgnored: 0,
    memoriesSaved: 0,
    contextItemsInjected: 0,
    retrievalLatencyMs: 0,
  },

  addMemory: (factText, category = 'IMPORTANT_FACT', options = {}) => {
    const fact = factText.trim();
    if (!fact || !get().memoryEnabled || !get().hydrated || get().storageError) return undefined;
    const now = Date.now();
    const scope = options.scope || 'global';
    const normalizedCategory = legacyCategoryMap[category] || category as MemoryCategory;
    const key = options.key || inferMemoryKey(fact);
    let saved: MemoryRecord | undefined;
    set((state) => {
      const existing = state.memories.find((m) => m.isActive && m.scope === scope && m.category === normalizedCategory && m.key === key &&
        (scope !== 'project' || m.projectId === options.projectId) &&
        (scope !== 'conversation' || m.conversationId === options.conversationId));
      if (existing) {
        saved = { ...existing, factText: fact, previousValue: existing.factText, updatedAt: now,
          confidence: options.confidence ?? 1, importance: options.importance ?? existing.importance,
          source: options.source || 'explicit_user', lifetime: options.lifetime || existing.lifetime, expiresAt: options.expiresAt,
          kind: options.kind || existing.kind };
        const memories = state.memories.map((m) => m.id === existing.id ? saved! : m);
        persist(memories, state.memoryEnabled);
        return { memories };
      }
      saved = {
        id: `mem-${now}-${Math.random().toString(36).slice(2, 8)}`, factText: fact, category: normalizedCategory,
        scope, projectId: options.projectId, conversationId: options.conversationId, key,
        kind: options.kind || 'fact',
        confidence: options.confidence ?? 1, importance: options.importance ?? 0.75,
        source: options.source || 'explicit_user', lifetime: options.lifetime || 'long_term',
        accessCount: 0, createdAt: now, updatedAt: now, isActive: true, expiresAt: options.expiresAt,
      };
      const memories = [saved, ...state.memories];
      persist(memories, state.memoryEnabled);
      return { memories };
    });
    return saved;
  },

  updateMemory: (id, patch) => set((state) => {
    const memories = state.memories.map((m) => m.id === id ? { ...m, ...patch, updatedAt: Date.now() } : m);
    persist(memories, state.memoryEnabled);
    return { memories };
  }),

  deleteMemory: async (id) => get().deleteMemories([id]),
  deleteMemories: async (ids) => {
    if (!get().hydrated) await hydrateMemoryStore();
    const state = get();
    const deleted = new Set(ids);
    const memories = state.memories.filter((m) => !deleted.has(m.id));
    set({ memories });
    try {
      await LocalMemoryRepository.save(memories, state.memoryEnabled);
      set({ storageError: null });
    } catch {
      set({ memories: state.memories, storageError: 'Could not securely save the memory deletion.' });
      throw new Error('Memory deletion could not be persisted.');
    }
  },
  disableMemory: (id) => set((state) => {
    const memories = state.memories.map((m) => m.id === id ? { ...m, isActive: false, updatedAt: Date.now() } : m);
    persist(memories, state.memoryEnabled);
    return { memories };
  }),
  enableMemory: (id) => set((state) => {
    const memories = state.memories.map((m) => m.id === id ? { ...m, isActive: true, updatedAt: Date.now() } : m);
    persist(memories, state.memoryEnabled);
    return { memories };
  }),
  setMemoryEnabled: (memoryEnabled) => {
    if (memoryEnabled && get().storageError) return;
    set({ memoryEnabled });
    if (get().hydrated && !get().storageError) persist(get().memories, memoryEnabled);
  },
  clearAll: async (scope) => {
    if (!get().hydrated) await hydrateMemoryStore();
    const state = get();
    const memories = scope ? state.memories.filter((m) => m.scope !== scope) : [];
    set({ memories });
    try {
      if (scope) await LocalMemoryRepository.save(memories, state.memoryEnabled);
      else await LocalMemoryRepository.clear();
      set({ storageError: null });
    } catch {
      set({ memories: state.memories, storageError: 'Could not securely clear the memory vault.' });
      throw new Error('Memory deletion could not be persisted.');
    }
  },

  searchMemories: (query, scope) => {
    const q = query.toLowerCase().trim();
    return get().memories.filter((m) => m.isActive && (!scope || m.scope === scope) &&
      (!q || m.factText.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)));
  },

  getRelevantMemories: (query, context, limit = 5) => {
    const startedAt = Date.now();
    if (!get().memoryEnabled) {
      set((state) => ({
        lastRetrievalDiagnostics: [],
        lastRetrievalQuery: query,
        lastRequestDiagnostics: {
          ...state.lastRequestDiagnostics,
          memoriesRetrieved: 0,
          memoriesInjected: 0,
          memoriesIgnored: 0,
          retrievalLatencyMs: Date.now() - startedAt,
        },
      }));
      return [];
    }
    const eligible = MemoryEngine.filterByScope(get().memories, context);
    const ranked = MemoryEngine.rankRelevantMemories(query, eligible, limit);
    set((state) => ({
      lastRetrievalQuery: query,
      lastRetrievalDiagnostics: ranked.map(({ memory, score, matched }) => ({
        memoryId: memory.id, scope: memory.scope, source: memory.source, confidence: memory.confidence, importance: memory.importance, score,
        reason: matched ? `Matched ${matched} query term(s); ranked by importance, confidence and recency` : 'High importance, confidence and recency',
      })),
      lastRequestDiagnostics: {
        ...state.lastRequestDiagnostics,
        memoriesRetrieved: ranked.length,
        memoriesInjected: ranked.length,
        memoriesIgnored: Math.max(0, eligible.length - ranked.length),
        retrievalLatencyMs: Date.now() - startedAt,
      },
    }));
    return ranked.map(({ memory }) => memory);
  },

  recordMemoryUse: (ids) => {
    if (!ids.length) return;
    const used = new Set(ids);
    set((state) => {
      const memories = state.memories.map((m) => used.has(m.id) ? { ...m, accessCount: m.accessCount + 1, lastUsedAt: Date.now() } : m);
      persist(memories, state.memoryEnabled);
      return { memories };
    });
  },
  recordContextBuild: (conversationId, messagesAvailable, messagesRetrieved) => set((state) => ({
    lastRequestDiagnostics: {
      ...state.lastRequestDiagnostics,
      conversationId,
      messagesAvailable,
      messagesRetrieved,
      contextItemsInjected: messagesRetrieved + state.lastRequestDiagnostics.memoriesInjected,
    },
  })),
  recordAutomaticMemoryOutcome: (candidatesConsidered, memoriesSaved) => set((state) => ({
    lastRequestDiagnostics: {
      ...state.lastRequestDiagnostics,
      candidatesConsidered,
      memoriesSaved,
    },
  })),
}));

let hydrationPromise: Promise<void> | null = null;
export function hydrateMemoryStore(): Promise<void> {
  if (hydrationPromise) return hydrationPromise;
  const current = useMemoryStore.getState();
  if (current.hydrated && !current.storageError) return Promise.resolve();
  if (useBiometricAuthStore.getState().isLocked) {
    useMemoryStore.setState({
      hydrated: false,
      storageError: 'App is locked with biometrics. Authenticate to access memory vault.',
    });
    return Promise.resolve();
  }
  hydrationPromise = (async () => {
    const stored = await LocalMemoryRepository.load();
    if (stored.error) {
      // Do not interpret locked/failed storage as empty or permanently disable memoryEnabled.
      useMemoryStore.setState({
        hydrated: false,
        storageError: stored.error,
      });
      return;
    }
    const now = Date.now();
    const activeRecords = stored.records.filter((record) => record.lifetime !== 'session_only' && (!record.expiresAt || record.expiresAt > now));
    let storageError: string | null = null;
    if (activeRecords.length !== stored.records.length) {
      try { await LocalMemoryRepository.save(activeRecords, stored.enabled); }
      catch { storageError = 'Expired memory could not be removed from encrypted storage.'; }
    }
    useMemoryStore.setState({ memories: activeRecords, memoryEnabled: stored.enabled, hydrated: true, storageError });
  })().finally(() => { hydrationPromise = null; });
  return hydrationPromise;
}
void hydrateMemoryStore();

function inferMemoryKey(fact: string): string {
  const normalized = fact.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const preference = normalized.match(/(?:i |user )?(?:now )?(?:prefer|like|want) (.+?) (?:for|when|in) (.+)/);
  if (preference) return `preference:${preference[2].trim()}`;
  if (/(?:i |user )?(?:now )?(?:prefer|like|want) /.test(normalized)) return 'preference:general';
  const personalFact = normalized.match(/(?:my|user'?s) ([a-z ]{2,40}) (?:is|are|=) /);
  if (personalFact) return `fact:${personalFact[1].trim()}`;
  return normalized.slice(0, 100);
}
