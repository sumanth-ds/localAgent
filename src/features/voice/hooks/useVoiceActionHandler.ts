import { useCallback, useEffect } from 'react';
import { BackHandler } from 'react-native';
import { useAgentActionStore } from '../../../state/useAgentActionStore';
import type { ContactCandidate } from '../../../types/agentControl';

export function useVoiceActionHandler() {
  const activeAction = useAgentActionStore((s) => s.pendingAction || s.activeAction);
  const executePendingAction = useAgentActionStore((s) => s.executePendingAction);
  const cancelPendingAction = useAgentActionStore((s) => s.cancelPendingAction);
  const selectDisambiguationCandidate = useAgentActionStore((s) => s.selectDisambiguationCandidate);

  // Back button cancels pending action
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (
        activeAction &&
        (activeAction.state === 'CONFIRMATION_REQUIRED' ||
          activeAction.state === 'AWAITING_SELECTION' ||
          activeAction.state === 'AWAITING_PERMISSION')
      ) {
        cancelPendingAction();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeAction, cancelPendingAction]);

  const confirmAction = useCallback(async () => {
    if (!activeAction) return;
    await executePendingAction(activeAction.id);
  }, [activeAction, executePendingAction]);

  const selectCandidate = useCallback(
    async (candidate: ContactCandidate) => {
      if (!activeAction) return;
      selectDisambiguationCandidate(activeAction.id, candidate);
      const updated = useAgentActionStore.getState().pendingAction;
      if (updated && !updated.requiresConfirmation) {
        await executePendingAction(updated.id);
      }
    },
    [activeAction, selectDisambiguationCandidate, executePendingAction]
  );

  const dismissAction = useCallback(() => {
    if (activeAction) {
      cancelPendingAction(activeAction.id);
    }
  }, [activeAction, cancelPendingAction]);

  return {
    activeAction,
    confirmAction,
    selectCandidate,
    dismissAction,
  };
}
