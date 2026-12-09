import type { AgentTask, TaskStep } from './contracts/AgentTask';
import type {
  CancellationOutcome,
  ExecutionContext,
  TaskCancellationRequest,
  TaskCancellationResult,
} from './contracts/ExecutionContext';
import type { ExecutionResult } from './contracts/ExecutionResult';
import { ExecutionRegistry } from './execution/ExecutionRegistry';
import { ExecutionRecovery } from './execution/ExecutionRecovery';
import { ExecutionVerifier } from './execution/ExecutionVerifier';
import { IdempotencyManager } from './execution/IdempotencyManager';
import { ConfirmationManager } from './security/ConfirmationManager';

export type StepAdapterExecutor = (
  step: TaskStep,
  context: ExecutionContext
) => Promise<{
  success: boolean;
  message: string;
  evidenceLevel?: ExecutionResult['evidenceLevel'];
  verified?: boolean;
  errorCode?: string;
  data?: Record<string, unknown>;
}>;

/**
 * Owns the independent lifecycle of an AgentTask (RECEIVED -> COMPLETED/PARTIALLY_COMPLETED/FAILED).
 * Continues running even if the voice session ends or the floating overlay disconnects.
 */
export class TaskExecutionManager {
  private static instance: TaskExecutionManager | null = null;
  private cancelledTokens = new Set<string>();
  private registry = ExecutionRegistry.getInstance();
  private idempotency = IdempotencyManager.getInstance();
  private confirmationManager = ConfirmationManager.getInstance();

  static getInstance(): TaskExecutionManager {
    if (!this.instance) {
      this.instance = new TaskExecutionManager();
    }
    return this.instance;
  }

  async executeTask(
    task: AgentTask,
    contextBase: Omit<ExecutionContext, 'taskId' | 'stepId' | 'idempotencyKey'>,
    executor: StepAdapterExecutor
  ): Promise<AgentTask> {
    this.registry.save(task);
    let completedCount = 0;

    for (const step of task.steps) {
      if (contextBase.signal.aborted || this.cancelledTokens.has(contextBase.cancellationToken)) {
        step.status = 'CANCELLED';
        task.status = completedCount > 0 ? 'PARTIALLY_COMPLETED' : 'CANCELLED';
        this.registry.save(task);
        return task;
      }

      // Stop dependent steps if prerequisite failed
      const prerequisiteFailed = step.dependsOn.some((depId) => {
        const dep = task.steps.find((s) => s.stepId === depId);
        return dep && dep.status !== 'COMPLETED';
      });
      if (prerequisiteFailed) {
        step.status = 'FAILED';
        step.result = {
          schemaVersion: 1,
          success: false,
          status: 'FAILED',
          executionMethod: step.action.executionMethod,
          evidenceLevel: 'NOT_ATTEMPTED',
          message: 'Skipped because a prerequisite step did not complete.',
          verified: false,
        };
        continue;
      }

      const idempCheck = this.idempotency.canExecute(step.idempotencyKey);
      if (!idempCheck.allowed) {
        step.status = 'FAILED';
        step.result = {
          schemaVersion: 1,
          success: false,
          status: 'FAILED',
          executionMethod: step.action.executionMethod,
          evidenceLevel: 'NOT_ATTEMPTED',
          message: idempCheck.reason || 'Duplicate execution prevented.',
          verified: false,
          errorCode: 'IDEMPOTENCY_BLOCKED',
        };
        continue;
      }

      if (step.action.requiresPhysicalConfirmation && !contextBase.confirmationId) {
        step.status = 'AWAITING_CONFIRMATION';
        task.status = 'AWAITING_CONFIRMATION';
        this.registry.save(task);
        return task;
      }

      step.status = 'EXECUTING';
      task.status = 'EXECUTING';
      this.idempotency.markInFlight(step.idempotencyKey);
      this.registry.save(task);

      try {
        const timeoutMs = 8000;
        const maxAttempts = step.action.isReversible ? 2 : 1;
        let rawResult: Awaited<ReturnType<StepAdapterExecutor>> | null = null;
        let lastErr: unknown = null;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          try {
            rawResult = await Promise.race([
              executor(step, {
                ...contextBase,
                taskId: task.taskId,
                stepId: step.stepId,
                idempotencyKey: step.idempotencyKey,
              }),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error(`Step ${step.action.operation} timed out after ${timeoutMs}ms`)), timeoutMs)
              ),
            ]);
            if (rawResult.success || !step.action.isReversible) {
              break;
            }
          } catch (err) {
            lastErr = err;
            if (attempt >= maxAttempts || contextBase.signal.aborted) {
              throw err;
            }
          }
        }

        if (!rawResult) {
          throw lastErr instanceof Error ? lastErr : new Error('Step execution produced no result.');
        }

        step.status = 'VERIFYING';
        const verifiedResult = ExecutionVerifier.verify({
          action: step.action,
          rawResult,
        });
        step.result = verifiedResult;

        if (verifiedResult.success) {
          step.status = 'COMPLETED';
          this.idempotency.markCompleted(step.idempotencyKey);
          completedCount++;
        } else {
          step.status = verifiedResult.status === 'OUTCOME_UNKNOWN' ? 'OUTCOME_UNKNOWN' : 'FAILED';
          if (step.status === 'OUTCOME_UNKNOWN') {
            this.idempotency.markOutcomeUnknown(step.idempotencyKey);
          } else {
            this.idempotency.markFailed(step.idempotencyKey);
          }
        }
      } catch (err) {
        const recovery = ExecutionRecovery.evaluateTimeoutOrCrash(step.action, true);
        step.status = recovery.nextStatus;
        step.result = {
          schemaVersion: 1,
          success: false,
          status: recovery.nextStatus === 'OUTCOME_UNKNOWN' ? 'OUTCOME_UNKNOWN' : 'FAILED',
          executionMethod: step.action.executionMethod,
          evidenceLevel: 'OUTCOME_UNKNOWN',
          message: err instanceof Error ? err.message : recovery.reason,
          verified: false,
        };
        if (recovery.nextStatus === 'OUTCOME_UNKNOWN') {
          this.idempotency.markOutcomeUnknown(step.idempotencyKey);
        } else {
          this.idempotency.markFailed(step.idempotencyKey);
        }
      }
      this.registry.save(task);
    }

    if (completedCount === task.steps.length && task.steps.length > 0) {
      task.status = 'COMPLETED';
    } else if (completedCount > 0) {
      task.status = 'PARTIALLY_COMPLETED';
    } else if (task.steps.some((s) => s.status === 'OUTCOME_UNKNOWN')) {
      task.status = 'OUTCOME_UNKNOWN';
    } else {
      task.status = 'FAILED';
    }
    this.registry.save(task);
    return task;
  }

  requestCancellation(req: TaskCancellationRequest): TaskCancellationResult {
    this.cancelledTokens.add(req.cancellationToken);
    this.confirmationManager.revokeForTask(req.taskId);

    const task = this.registry.get(req.taskId);
    if (!task) {
      return {
        schemaVersion: 1,
        taskId: req.taskId,
        outcome: 'CANCELLATION_OUTCOME_UNKNOWN',
        reason: 'Task not found in execution registry.',
      };
    }

    if (task.status === 'COMPLETED') {
      return {
        schemaVersion: 1,
        taskId: req.taskId,
        outcome: 'CANCELLATION_TOO_LATE',
        reason: 'Task has already completed.',
      };
    }

    const hasInFlightIrreversible = task.steps.some(
      (s) => (s.status === 'EXECUTING' || s.status === 'VERIFYING') && !s.action.isReversible
    );
    const outcome: CancellationOutcome = hasInFlightIrreversible
      ? 'CANCELLATION_OUTCOME_UNKNOWN'
      : 'CANCELLATION_COMPLETED';

    this.registry.updateStatus(req.taskId, 'CANCELLED', req.reason);
    return {
      schemaVersion: 1,
      taskId: req.taskId,
      outcome,
      reason: req.reason,
    };
  }
}
