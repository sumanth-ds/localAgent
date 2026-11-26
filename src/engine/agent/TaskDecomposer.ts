import { CompoundActionChainer } from './CompoundActionChainer';
import type { AgentAction } from './contracts/AgentAction';
import type { TaskStep } from './contracts/AgentTask';
import { IdempotencyManager } from './execution/IdempotencyManager';

/**
 * Splits natural-language instructions into sub-commands and builds
 * dependency-ordered TaskSteps with unique idempotency keys.
 */
export class TaskDecomposer {
  static splitInstruction(transcript: string): string[] {
    if (CompoundActionChainer.isCompoundCommand(transcript)) {
      const parts = CompoundActionChainer.splitCompoundCommands(transcript);
      if (parts.length > 0) return parts;
    }
    const trimmed = transcript.trim();
    return trimmed ? [trimmed] : [];
  }

  static buildSteps(utteranceId: string, actions: AgentAction[]): TaskStep[] {
    const idempotency = IdempotencyManager.getInstance();
    return actions.map((action, index) => {
      const stepId = `step_${index + 1}_${action.actionId}`;
      const previousStepId = index > 0 ? `step_${index}_${actions[index - 1].actionId}` : null;
      return {
        stepId,
        index,
        action,
        status: 'PLANNING',
        idempotencyKey: idempotency.buildStepKey(utteranceId, index, action.app, action.operation),
        dependsOn: previousStepId ? [previousStepId] : [],
      };
    });
  }
}
