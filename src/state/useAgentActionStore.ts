import { create } from 'zustand';
import type { AgentActionPayload, ActionExecutionState } from '../types/agentControl';
import { IntentRouter } from '../engine/agent/IntentRouter';

interface AgentActionState {
  pendingAction: AgentActionPayload | null;
  activeAction: AgentActionPayload | null;
  actionHistory: AgentActionPayload[];

  setPendingAction: (action: AgentActionPayload | null) => void;
  setActiveAction: (action: AgentActionPayload | null) => void;
  updateActionState: (id: string, state: ActionExecutionState, errorMsg?: string) => void;
  executePendingAction: () => Promise<boolean>;
  cancelPendingAction: () => void;
}

export const useAgentActionStore = create<AgentActionState>((set, get) => ({
  pendingAction: null,
  activeAction: null,
  actionHistory: [],

  setPendingAction: (action) => set({ pendingAction: action }),
  setActiveAction: (action) => set({ activeAction: action }),

  updateActionState: (id, state, errorMsg) => {
    set((s) => {
      const updatedActive = s.activeAction && s.activeAction.id === id
        ? { ...s.activeAction, state, errorMessage: errorMsg }
        : s.activeAction;

      const updatedPending = s.pendingAction && s.pendingAction.id === id
        ? { ...s.pendingAction, state, errorMessage: errorMsg }
        : s.pendingAction;

      const updatedHistory = s.actionHistory.map((a) =>
        a.id === id ? { ...a, state, errorMessage: errorMsg } : a
      );

      return {
        activeAction: updatedActive,
        pendingAction: updatedPending,
        actionHistory: updatedHistory,
      };
    });
  },

  executePendingAction: async () => {
    const action = get().pendingAction;
    if (!action) return false;

    set({ activeAction: { ...action, state: 'EXECUTING' }, pendingAction: null });

    const router = IntentRouter.getInstance();
    const result = await router.executeAction(action, true);

    if (result.success) {
      set((s) => ({
        activeAction: { ...action, state: 'SUCCESS' as const },
        actionHistory: [{ ...action, state: 'SUCCESS' as const }, ...s.actionHistory].slice(0, 50),
      }));
      return true;
    } else {
      set((s) => ({
        activeAction: { ...action, state: 'FAILED' as const, errorMessage: result.message },
        actionHistory: [
          { ...action, state: 'FAILED' as const, errorMessage: result.message },
          ...s.actionHistory,
        ].slice(0, 50),
      }));
      return false;
    }
  },

  cancelPendingAction: () => {
    const action = get().pendingAction;
    if (action) {
      set((s) => ({
        pendingAction: null,
        activeAction: null,
        actionHistory: [{ ...action, state: 'FAILED' as const, errorMessage: 'Cancelled by user.' }, ...s.actionHistory],
      }));
    }
  },
}));
