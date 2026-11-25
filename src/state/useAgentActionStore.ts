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
  inFlightActionIds: Record<string, boolean>;

  setPendingAction: (action: AgentActionPayload | null, executor?: PendingActionExecutor) => void;
  setActiveAction: (action: AgentActionPayload | null) => void;
  updateActionState: (id: string, state: ActionExecutionState, errorMsg?: string) => void;
  executePendingAction: (actionId?: string) => Promise<boolean>;
  executeDirectAction: (
    action: AgentActionPayload,
    executor?: PendingActionExecutor
  ) => Promise<{ success: boolean; message: string }>;
  cancelPendingAction: (actionId?: string) => void;
}

export const useAgentActionStore = create<AgentActionState>((set, get) => ({
  pendingAction: null,
  pendingActionExecutor: null,
  activeAction: null,
  actionHistory: [],
  inFlightActionIds: {},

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
    if (get().inFlightActionIds[action.id]) return false;
    const executor = get().pendingActionExecutor;

    set((s) => ({
      activeAction: { ...action, state: 'EXECUTING' },
      pendingAction: null,
      pendingActionExecutor: null,
      inFlightActionIds: { ...s.inFlightActionIds, [action.id]: true },
    }));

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

    set((s) => {
      const nextInFlight = { ...s.inFlightActionIds };
      delete nextInFlight[action.id];
      const nextState: ActionExecutionState = result.success ? 'SUCCESS' : 'FAILED';
      const updatedAction: AgentActionPayload = {
        ...action,
        state: nextState,
        errorMessage: result.success ? undefined : result.message,
      };
      return {
        activeAction: updatedAction,
        inFlightActionIds: nextInFlight,
        actionHistory: [updatedAction, ...s.actionHistory].slice(0, 50),
      };
    });
    return result.success;
  },

  executeDirectAction: async (action, executor) => {
    if (get().inFlightActionIds[action.id]) {
      return { success: false, message: 'Action is already in progress.' };
    }

    set((s) => ({
      activeAction: { ...action, state: 'EXECUTING' },
      inFlightActionIds: { ...s.inFlightActionIds, [action.id]: true },
    }));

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

    set((s) => {
      const nextInFlight = { ...s.inFlightActionIds };
      delete nextInFlight[action.id];
      const nextState: ActionExecutionState = result.success ? 'SUCCESS' : 'FAILED';
      const updatedAction: AgentActionPayload = {
        ...action,
        state: nextState,
        errorMessage: result.success ? undefined : result.message,
      };
      return {
        activeAction: updatedAction,
        inFlightActionIds: nextInFlight,
        actionHistory: [updatedAction, ...s.actionHistory].slice(0, 50),
      };
    });
    return result;
  },

  cancelPendingAction: (actionId) => {
    const action = get().pendingAction;
    if (action && (!actionId || action.id === actionId)) {
      const cancelledAction: AgentActionPayload = {
        ...action,
        state: 'CANCELLED',
        errorMessage: 'Cancelled by user.',
      };
      set((s) => ({
        pendingAction: null,
        pendingActionExecutor: null,
        activeAction: null,
        actionHistory: [cancelledAction, ...s.actionHistory].slice(0, 50),
      }));
    }
  },
}));
