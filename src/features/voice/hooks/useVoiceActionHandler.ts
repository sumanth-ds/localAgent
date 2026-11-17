import { useState, useCallback, useEffect } from 'react';
import { BackHandler } from 'react-native';
import { useAgentActionStore } from '../../../state/useAgentActionStore';

export function useVoiceActionHandler() {
  const [undoVisible, setUndoVisible] = useState(false);
  const [undoMessage, setUndoMessage] = useState('');

  const activeAction = useAgentActionStore((s) => s.pendingAction || s.activeAction);
  const executePendingAction = useAgentActionStore((s) => s.executePendingAction);
  const cancelPendingAction = useAgentActionStore((s) => s.cancelPendingAction);

  // Back button cancels pending action
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeAction) {
        cancelPendingAction();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeAction, cancelPendingAction]);

  const confirmAction = useCallback(async () => {
    if (!activeAction) return;
    const actionTitle = activeAction.title;
    const success = await executePendingAction(activeAction.id);
    if (success) {
      setUndoMessage(`Executed: ${actionTitle}`);
      setUndoVisible(true);
    }
  }, [activeAction, executePendingAction]);

  const dismissAction = useCallback(() => {
    if (activeAction) {
      cancelPendingAction(activeAction.id);
    }
  }, [activeAction, cancelPendingAction]);

  const dismissUndo = useCallback(() => {
    setUndoVisible(false);
  }, []);

  return {
    activeAction,
    undoVisible,
    undoMessage,
    confirmAction,
    dismissAction,
    dismissUndo,
  };
}
