import React from 'react';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { NotesSkillView } from './NotesSkillView';

interface TasksSkillViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

/**
 * Backward-compatible Tasks view wrapper backed by the unified `NotesSkillView`.
 */
export const TasksSkillView: React.FC<TasksSkillViewProps> = ({ onBack, onOpenDetails }) => {
  return (
    <NotesSkillView
      initialCategory="task"
      onBack={() => {
        triggerHaptic('light');
        onBack();
      }}
      onOpenDetails={onOpenDetails}
    />
  );
};
