import { AgentPlanner, type ScreenStepProposal } from './AgentPlanner';

export interface ScreenPerceptionAdapter {
  isAccessibilityAvailable(): boolean;
  inspectScreen(): Promise<string>;
  executeScreenAction(step: ScreenStepProposal): Promise<{ success: boolean; message: string }>;
  verifyStateChanged(beforeTree: string): Promise<boolean>;
  requestConfirmation?(step: ScreenStepProposal): Promise<boolean>;
}

export interface ScreenLoopResult {
  success: boolean;
  status: 'COMPLETED' | 'CANCELLED' | 'CONFIRMATION_DECLINED' | 'MAX_STEPS_REACHED' | 'UNAVAILABLE' | 'FAILED';
  stepsExecuted: number;
  history: string[];
  message: string;
}

const DEFAULT_MAX_STEPS = 8;

/**
 * Bounded Observe -> Plan -> Act -> Verify loop for cross-app Android UI automation.
 * Degrades gracefully when AccessibilityService is unavailable (e.g. Play flavor).
 */
export class ScreenAgentLoop {
  constructor(private readonly planner: AgentPlanner = AgentPlanner.getInstance()) {}

  async run(
    goal: string,
    adapter: ScreenPerceptionAdapter,
    options: {
      maxSteps?: number;
      signal?: AbortSignal;
      localModelAvailable?: boolean;
    } = {}
  ): Promise<ScreenLoopResult> {
    if (!adapter.isAccessibilityAvailable()) {
      return {
        success: false,
        status: 'UNAVAILABLE',
        stepsExecuted: 0,
        history: [],
        message: 'Accessibility automation is unavailable in this mode; use intent-based actions.',
      };
    }

    const maxSteps = Math.min(options.maxSteps ?? DEFAULT_MAX_STEPS, 12);
    const history: string[] = [];

    for (let stepIndex = 0; stepIndex < maxSteps; stepIndex++) {
      if (options.signal?.aborted) {
        return {
          success: false,
          status: 'CANCELLED',
          stepsExecuted: stepIndex,
          history,
          message: 'Screen automation cancelled.',
        };
      }

      // 1. Observe current UI hierarchy
      const uiTree = await adapter.inspectScreen();

      // 2. Plan next atomic step
      const proposal = await this.planner.proposeNextScreenAction(goal, uiTree, history, {
        localModelAvailable: options.localModelAvailable,
        signal: options.signal,
      });

      if (!proposal.success || !proposal.step) {
        return {
          success: false,
          status: 'FAILED',
          stepsExecuted: stepIndex,
          history,
          message: proposal.reason || 'Failed to plan next screen step.',
        };
      }

      const step = proposal.step;

      if (step.action === 'DONE') {
        return {
          success: true,
          status: 'COMPLETED',
          stepsExecuted: stepIndex,
          history,
          message: step.reason || 'Completed screen task.',
        };
      }

      if (step.action === 'FAIL') {
        return {
          success: false,
          status: 'FAILED',
          stepsExecuted: stepIndex,
          history,
          message: step.reason || 'Screen task could not be completed.',
        };
      }

      // 3. Enforce confirmation gate on sensitive steps
      if (step.requiresConfirmation && adapter.requestConfirmation) {
        const approved = await adapter.requestConfirmation(step);
        if (!approved) {
          return {
            success: false,
            status: 'CONFIRMATION_DECLINED',
            stepsExecuted: stepIndex,
            history,
            message: 'Action cancelled by user confirmation gate.',
          };
        }
      }

      // 4. Act
      const execResult = await adapter.executeScreenAction(step);
      const summary = `${step.action}(${step.targetText || step.nodeId || step.direction || ''}) -> ${execResult.success ? 'ok' : 'fail'}`;
      history.push(summary);

      if (!execResult.success) {
        return {
          success: false,
          status: 'FAILED',
          stepsExecuted: stepIndex + 1,
          history,
          message: execResult.message,
        };
      }

      // 5. Verify UI transition before continuing
      await adapter.verifyStateChanged(uiTree);
    }

    return {
      success: false,
      status: 'MAX_STEPS_REACHED',
      stepsExecuted: maxSteps,
      history,
      message: `Stopped after reaching max ${maxSteps} screen steps.`,
    };
  }
}
