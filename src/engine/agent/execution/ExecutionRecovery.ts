import type { AgentAction } from '../contracts/AgentAction';
import type { TaskStep } from '../contracts/AgentTask';

export interface RecoveryDecision {
  shouldRetry: boolean;
  nextStatus: 'FAILED' | 'OUTCOME_UNKNOWN';
  reason: string;
}

/**
 * Handles timeouts, process-death reconciliation, and partial failures
 * without ever blindly retrying an uncertain external side effect.
 */
export class ExecutionRecovery {
  static evaluateTimeoutOrCrash(action: AgentAction, timedOutDuringSideEffect: boolean): RecoveryDecision {
    if (!action.isReversible || timedOutDuringSideEffect) {
      return {
        shouldRetry: false,
        nextStatus: 'OUTCOME_UNKNOWN',
        reason:
          'Execution was interrupted or timed out during a potential side effect; outcome is unknown and will not be retried automatically.',
      };
    }

    return {
      shouldRetry: false,
      nextStatus: 'FAILED',
      reason: 'Reversible operation timed out before completion.',
    };
  }

  static reconcileInterruptedSteps(steps: TaskStep[]): TaskStep[] {
    return steps.map((step) => {
      if (step.status === 'EXECUTING' || step.status === 'VERIFYING') {
        const decision = this.evaluateTimeoutOrCrash(step.action, !step.action.isReversible);
        return {
          ...step,
          status: decision.nextStatus,
          result: step.result ?? {
            schemaVersion: 1,
            success: false,
            status: decision.nextStatus === 'OUTCOME_UNKNOWN' ? 'OUTCOME_UNKNOWN' : 'FAILED',
            executionMethod: step.action.executionMethod,
            evidenceLevel: 'OUTCOME_UNKNOWN',
            message: decision.reason,
            verified: false,
          },
        };
      }
      return step;
    });
  }
}
