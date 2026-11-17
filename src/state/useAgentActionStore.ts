import { create } from 'zustand';
import type {
  AgentActionPayload,
  ActionExecutionState,
  PendingActionExecutor,
} from '../types/agentControl';
import { IntentRouter } from '../engine/agent/IntentRouter';
import { useBiometricAuthStore } from './useBiometricAuthStore';

interface AgentActionState {
  pendingAction: AgentActionPayload | null;
  pendingActionExecutor: PendingActionExecutor | null;
  activeAction: AgentActionPayload | null;
  actionHistory: AgentActionPayload[];

  setPendingAction: (action: AgentActionPayload | null, executor?: PendingActionExecutor) => void;
  setActiveAction: (action: AgentActionPayload | null) => void;
  updateActionState: (id: string, state: ActionExecutionState, errorMsg?: string) => void;
  executePendingAction: (actionId?: string) => Promise<boolean>;
  cancelPendingAction: (actionId?: string) => void;
}

export const useAgentActionStore = create<AgentActionState>((set, get) => ({
  pendingAction: null,
  pendingActionExecutor: null,
  activeAction: null,
  actionHistory: [],

  setPendingAction: (action, executor) => set((s) => ({
    pendingAction: action,
    activeAction: action ?? (s.activeAction?.state === 'CONFIRMATION_REQUIRED' ? null : s.activeAction),
    pendingActionExecutor: action ? executor ?? null : null,
  })),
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

  executePendingAction: async (actionId) => {
    const action = get().pendingAction;
    if (!action || (actionId && action.id !== actionId)) return false;
    const executor = get().pendingActionExecutor;

    set({
      activeAction: { ...action, state: 'EXECUTING' },
      pendingAction: null,
      pendingActionExecutor: null,
    });

    let result: { success: boolean; message: string };
    try {
      if (useBiometricAuthStore.getState().isLocked &&
          ['phone', 'sms', 'whatsapp'].includes(action.app)) {
        result = {
          success: false,
          message: 'Biometric authentication is required before this action can continue.',
        };
      } else {
        result = executor
          ? await executor()
          : await IntentRouter.getInstance().executeAction(action, true);
      }
    } catch (error) {
      result = {
        success: false,
        message: error instanceof Error ? error.message : 'Action execution failed.',
      };
    }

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

  cancelPendingAction: (actionId) => {
    const action = get().pendingAction;
    if (action && (!actionId || action.id === actionId)) {
      set((s) => ({
        pendingAction: null,
        pendingActionExecutor: null,
        activeAction: null,
        actionHistory: [{ ...action, state: 'FAILED' as const, errorMessage: 'Cancelled by user.' }, ...s.actionHistory],
      }));
    }
  },
}));
