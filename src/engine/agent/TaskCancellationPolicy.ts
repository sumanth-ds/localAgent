import type { AgentTask } from './contracts/AgentTask';

export type NewInstructionDisposition = 'CANCEL_ACTIVE' | 'QUEUE' | 'COEXIST';

/**
 * Decides how a new user instruction interacts with an already-running task.
 * Never silently cancels an irreversible in-flight action.
 */
export class TaskCancellationPolicy {
  private static readonly EXPLICIT_CANCEL_REGEX = /^(cancel|stop|abort|never\s*mind|cancel\s+that|actually,?\s*cancel\s+that)$/i;

  static isExplicitCancelUtterance(transcript: string): boolean {
    return this.EXPLICIT_CANCEL_REGEX.test(transcript.trim());
  }

  static evaluateNewInstruction(activeTask: AgentTask | undefined, newTranscript: string): NewInstructionDisposition {
    if (!activeTask) {
      return 'COEXIST';
    }

    if (this.isExplicitCancelUtterance(newTranscript)) {
      return 'CANCEL_ACTIVE';
    }

    const hasInFlightIrreversibleStep = activeTask.steps.some(
      (step) => (step.status === 'EXECUTING' || step.status === 'VERIFYING') && !step.action.isReversible
    );

    if (hasInFlightIrreversibleStep) {
      return 'QUEUE';
    }

    if (activeTask.status === 'AWAITING_CONFIRMATION') {
      return 'COEXIST';
    }

    return 'QUEUE';
  }
}
