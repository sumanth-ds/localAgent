import { create } from 'zustand';
import type {
  AgentActionPayload,
  ActionExecutionState,
  ContactCandidate,
  ExecutionEvidenceLevel,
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
  updateActionState: (
    id: string,
    state: ActionExecutionState,
    errorMsg?: string,
    extra?: Partial<Pick<AgentActionPayload, 'evidenceLevel' | 'handedOffApp' | 'disambiguation' | 'permissionRequired' | 'details' | 'subtitle' | 'confirmationPrompt' | 'requiresConfirmation'>>
  ) => void;
  selectDisambiguationCandidate: (actionId: string, candidate: ContactCandidate) => void;
  executePendingAction: (actionId?: string) => Promise<boolean>;
  executeDirectAction: (
    action: AgentActionPayload,
    executor?: PendingActionExecutor
  ) => Promise<{ success: boolean; message: string; handedOff?: boolean; evidenceLevel?: ExecutionEvidenceLevel }>;
  cancelPendingAction: (actionId?: string) => void;
}

function resolveOutcome(
  result: Awaited<ReturnType<PendingActionExecutor>>
): { state: ActionExecutionState; evidenceLevel: ExecutionEvidenceLevel } {
  if (result.waitingForNetwork) {
    return { state: 'WAITING_FOR_NETWORK', evidenceLevel: 'NONE' };
  }
  if (result.needsSelection) {
    return { state: 'AWAITING_SELECTION', evidenceLevel: 'NONE' };
  }
  if (result.permissionRequired && result.permissionRequired.length > 0 && !result.success) {
    return { state: 'AWAITING_PERMISSION', evidenceLevel: 'NONE' };
  }
  if (!result.success) {
    return { state: 'FAILED', evidenceLevel: result.evidenceLevel ?? 'FAILED' };
  }
  if (result.handedOff || result.evidenceLevel === 'HANDED_OFF') {
    return { state: 'HANDED_OFF', evidenceLevel: 'HANDED_OFF' };
  }
  return { state: 'SUCCESS', evidenceLevel: result.evidenceLevel ?? 'VERIFIED_COMPLETED' };
}

export const useAgentActionStore = create<AgentActionState>((set, get) => ({
  pendingAction: null,
  pendingActionExecutor: null,
  activeAction: null,
  actionHistory: [],
  inFlightActionIds: {},

  setPendingAction: (action, executor) => set((s) => ({
    pendingAction: action,
    activeAction:
      action ??
      (s.activeAction?.state === 'CONFIRMATION_REQUIRED' ||
      s.activeAction?.state === 'AWAITING_SELECTION'
        ? null
        : s.activeAction),
    pendingActionExecutor: action ? executor ?? null : null,
  })),
  setActiveAction: (action) => set({ activeAction: action }),

  updateActionState: (id, state, errorMsg, extra) => {
    set((s) => {
      const patch = { state, errorMessage: errorMsg, ...extra };
      const updatedActive = s.activeAction && s.activeAction.id === id
        ? { ...s.activeAction, ...patch }
        : s.activeAction;

      const updatedPending = s.pendingAction && s.pendingAction.id === id
        ? { ...s.pendingAction, ...patch }
        : s.pendingAction;

      const updatedHistory = s.actionHistory.map((a) =>
        a.id === id ? { ...a, ...patch } : a
      );

      return {
        activeAction: updatedActive,
        pendingAction: updatedPending,
        actionHistory: updatedHistory,
      };
    });
  },

  selectDisambiguationCandidate: (actionId, candidate) => {
    const state = get();
    const target =
      (state.pendingAction?.id === actionId ? state.pendingAction : null) ??
      (state.activeAction?.id === actionId ? state.activeAction : null);
    if (!target) return;

    const updatedDetails = {
      ...target.details,
      contact: candidate.name,
      phone: candidate.phone,
    };
    const nextState: ActionExecutionState = target.requiresConfirmation
      ? 'CONFIRMATION_REQUIRED'
      : 'INTENT_DETECTED';
    const nextPrompt =
      target.app === 'phone'
        ? `Call ${candidate.name} (${candidate.maskedPhone})? Review and confirm before the call starts.`
        : target.app === 'sms'
          ? `Send SMS to ${candidate.name} (${candidate.maskedPhone})? Review and confirm to continue.`
          : target.app === 'whatsapp'
            ? `Open WhatsApp for ${candidate.name} (${candidate.maskedPhone})? Review and confirm to continue.`
            : target.confirmationPrompt;

    const updatedAction: AgentActionPayload = {
      ...target,
      subtitle: `${candidate.name} · ${candidate.maskedPhone}`,
      details: updatedDetails,
      state: nextState,
      confirmationPrompt: nextPrompt,
      disambiguation: target.disambiguation
        ? { ...target.disambiguation, selectedCandidate: candidate }
        : undefined,
    };

    set({
      pendingAction: updatedAction,
      activeAction: updatedAction,
    });
  },

  executePendingAction: async (actionId) => {
    const action = get().pendingAction;
    if (!action || (actionId && action.id !== actionId)) return false;
    if (get().inFlightActionIds[action.id]) return false;
    const executor = get().pendingActionExecutor;

    set((s) => ({
      activeAction: { ...action, state: 'EXECUTING', evidenceLevel: 'ATTEMPTED' },
      pendingAction: null,
      pendingActionExecutor: null,
      inFlightActionIds: { ...s.inFlightActionIds, [action.id]: true },
    }));

    let result: Awaited<ReturnType<PendingActionExecutor>>;
    try {
      if (useBiometricAuthStore.getState().isLocked &&
          ['phone', 'sms', 'whatsapp'].includes(action.app)) {
        result = {
          success: false,
          message: 'Biometric authentication is required before this action can continue.',
          evidenceLevel: 'FAILED',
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
        evidenceLevel: 'FAILED',
      };
    }

    const { state: nextState, evidenceLevel } = resolveOutcome(result);
    set((s) => {
      const nextInFlight = { ...s.inFlightActionIds };
      delete nextInFlight[action.id];
      const updatedAction: AgentActionPayload = {
        ...action,
        state: nextState,
        evidenceLevel,
        handedOffApp: result.handedOffApp,
        permissionRequired: result.permissionRequired,
        disambiguation: result.needsSelection && result.candidates
          ? { query: action.details.contact || action.details.phone || '', candidates: result.candidates }
          : action.disambiguation,
        errorMessage: result.success ? undefined : result.message,
      };
      const keepPending =
        nextState === 'AWAITING_SELECTION' || nextState === 'WAITING_FOR_NETWORK';
      return {
        activeAction: updatedAction,
        pendingAction: keepPending ? updatedAction : s.pendingAction,
        pendingActionExecutor: keepPending ? executor : s.pendingActionExecutor,
        inFlightActionIds: nextInFlight,
        actionHistory: keepPending
          ? s.actionHistory
          : [updatedAction, ...s.actionHistory].slice(0, 50),
      };
    });
    return result.success;
  },

  executeDirectAction: async (action, executor) => {
    if (get().inFlightActionIds[action.id]) {
      return { success: false, message: 'Action is already in progress.' };
    }

    set((s) => ({
      activeAction: { ...action, state: 'EXECUTING', evidenceLevel: 'ATTEMPTED' },
      inFlightActionIds: { ...s.inFlightActionIds, [action.id]: true },
    }));

    let result: Awaited<ReturnType<PendingActionExecutor>>;
    try {
      if (useBiometricAuthStore.getState().isLocked &&
          ['phone', 'sms', 'whatsapp'].includes(action.app)) {
        result = {
          success: false,
          message: 'Biometric authentication is required before this action can continue.',
          evidenceLevel: 'FAILED',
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
        evidenceLevel: 'FAILED',
      };
    }

    const { state: nextState, evidenceLevel } = resolveOutcome(result);
    set((s) => {
      const nextInFlight = { ...s.inFlightActionIds };
      delete nextInFlight[action.id];
      const updatedAction: AgentActionPayload = {
        ...action,
        state: nextState,
        evidenceLevel,
        handedOffApp: result.handedOffApp,
        permissionRequired: result.permissionRequired,
        disambiguation: result.needsSelection && result.candidates
          ? { query: action.details.contact || action.details.phone || '', candidates: result.candidates }
          : action.disambiguation,
        errorMessage: result.success ? undefined : result.message,
      };
      return {
        activeAction: updatedAction,
        pendingAction: nextState === 'AWAITING_SELECTION' ? updatedAction : s.pendingAction,
        pendingActionExecutor: nextState === 'AWAITING_SELECTION' ? (executor ?? null) : s.pendingActionExecutor,
        inFlightActionIds: nextInFlight,
        actionHistory:
          nextState === 'AWAITING_SELECTION'
            ? s.actionHistory
            : [updatedAction, ...s.actionHistory].slice(0, 50),
      };
    });
    return {
      success: result.success,
      message: result.message,
      handedOff: result.handedOff,
      evidenceLevel,
    };
  },

  cancelPendingAction: (actionId) => {
    const state = get();
    const action =
      (state.pendingAction && (!actionId || state.pendingAction.id === actionId)
        ? state.pendingAction
        : null) ??
      (state.activeAction &&
      (!actionId || state.activeAction.id === actionId) &&
      (state.activeAction.state === 'CONFIRMATION_REQUIRED' ||
        state.activeAction.state === 'AWAITING_SELECTION' ||
        state.activeAction.state === 'AWAITING_PERMISSION')
        ? state.activeAction
        : null);

    if (action) {
      const cancelledAction: AgentActionPayload = {
        ...action,
        state: 'CANCELLED',
        evidenceLevel: 'CANCELLED',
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
