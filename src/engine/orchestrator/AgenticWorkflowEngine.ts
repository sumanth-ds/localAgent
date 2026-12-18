import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import type { WorkflowStage, WorkflowStepSummary } from '../../types/agentControl';
import { generateSecureId } from '../../shared/utils/secureId';

export type WorkflowLoop = 'LOOP_A_REFLEX' | 'LOOP_B_PLANNER';
export type WorkflowTaskType = 'todo_command' | 'research_report' | 'order_or_booking' | 'general';
export type DeviceTier = 1 | 2 | 3;

export interface WorkflowStep extends WorkflowStepSummary {
  tool: string;
  requiresInternet: boolean;
  riskClass: 0 | 1 | 2 | 3 | 4;
  idempotencyKey: string;
  postcondition?: string;
}

export interface AgenticWorkflowPlan {
  id: string;
  command: string;
  loop: WorkflowLoop;
  taskType: WorkflowTaskType;
  currentStage: WorkflowStage;
  requiresInternet: boolean;
  steps: WorkflowStep[];
  maxSteps: number;
  createdAt: number;
  offlinePrompt?: string;
}

export interface StepExecutionResult {
  success: boolean;
  verified: boolean;
  message: string;
  handedOff?: boolean;
  waitingForNetwork?: boolean;
}

export interface WorkflowExecutionResult {
  plan: AgenticWorkflowPlan;
  status: 'COMPLETED' | 'WAITING_FOR_NETWORK' | 'FAILED';
  summary: string;
  sources: string[];
}

export interface NetworkChecker {
  isInternetAvailable: () => boolean;
  openNetworkSettingsPanel: () => boolean;
}

const DEFAULT_NETWORK_CHECKER: NetworkChecker = {
  isInternetAvailable: () => {
    if (ExpoAgentTools?.isNetworkAvailable) {
      return ExpoAgentTools.isNetworkAvailable();
    }
    return true;
  },
  openNetworkSettingsPanel: () => {
    if (ExpoAgentTools?.openNetworkSettingsPanel) {
      return ExpoAgentTools.openNetworkSettingsPanel();
    }
    return false;
  },
};

const MAX_STEPS_BY_TIER: Record<DeviceTier, number> = {
  1: 4,
  2: 3,
  3: 2,
};

const INTERNET_TASK_PATTERN =
  /\b(book\s+(?:a\s+)?(?:ticket|flight|train|bus|cab|hotel|movie)|order\s+(?:a\s+)?(?:dress|food|pizza|grocery|groceries|shirt|shoes)|buy\s+|shop\s+|checkout|swiggy|zomato|amazon|flipkart|myntra|uber|ola|irctc|makemytrip)\b/i;

const RESEARCH_TASK_PATTERN =
  /\b(research|compare|comparison|analyze|analyse|report|options|trade[- ]?offs?|budget|specifications|specs)\b/i;

const REFLEX_TODO_PATTERN =
  /^(?:add\s+task|todo|to-do|remind\s+me|set\s+(?:an?\s+)?alarm|set\s+(?:a\s+)?timer|call\s+|open\s+)/i;

export function maxPlanStepsForTier(tier: DeviceTier): number {
  return MAX_STEPS_BY_TIER[tier];
}

export function classifyWorkflowTask(command: string): {
  loop: WorkflowLoop;
  taskType: WorkflowTaskType;
  requiresInternet: boolean;
} {
  const trimmed = command.trim();
  if (REFLEX_TODO_PATTERN.test(trimmed) && !/\band\b|\bthen\b/i.test(trimmed)) {
    return {
      loop: 'LOOP_A_REFLEX',
      taskType: 'todo_command',
      requiresInternet: false,
    };
  }
  if (INTERNET_TASK_PATTERN.test(trimmed)) {
    return {
      loop: 'LOOP_B_PLANNER',
      taskType: 'order_or_booking',
      requiresInternet: true,
    };
  }
  if (RESEARCH_TASK_PATTERN.test(trimmed)) {
    return {
      loop: 'LOOP_B_PLANNER',
      taskType: 'research_report',
      requiresInternet: false,
    };
  }
  return {
    loop: 'LOOP_B_PLANNER',
    taskType: 'general',
    requiresInternet: false,
  };
}

export function buildOfflineNetworkMessage(command: string): string {
  const preview = command.trim().slice(0, 64);
  return `Internet connection is required to complete "${preview}". Turn on Wi-Fi or mobile data to continue.`;
}

export function checkNetworkPreFlight(checker: NetworkChecker = DEFAULT_NETWORK_CHECKER): boolean {
  return checker.isInternetAvailable();
}

export function openDeviceNetworkSettings(checker: NetworkChecker = DEFAULT_NETWORK_CHECKER): boolean {
  return checker.openNetworkSettingsPanel();
}

/**
 * Builds a bounded, latency-focused execution plan for any user command.
 * Loop A handles single-step reflex commands; Loop B caps plans at 2-4 steps by device tier.
 */
export function planUserCommand(
  command: string,
  options: { tier?: DeviceTier } = {}
): AgenticWorkflowPlan {
  const tier = options.tier ?? 1;
  const maxSteps = maxPlanStepsForTier(tier);
  const { loop, taskType, requiresInternet } = classifyWorkflowTask(command);
  const planId = generateSecureId('plan');

  let rawSteps: WorkflowStep[];

  if (taskType === 'todo_command') {
    rawSteps = [
      {
        id: `${planId}_1`,
        stage: 'EXECUTE_VERIFY',
        tool: 'create_task_reflex',
        label: 'Execute command & verify',
        requiresInternet: false,
        riskClass: 1,
        idempotencyKey: `${planId}_step_1`,
        postcondition: 'record_exists',
        status: 'pending',
      },
    ];
  } else if (taskType === 'research_report') {
    rawSteps = [
      {
        id: `${planId}_1`,
        stage: 'RESEARCH',
        tool: 'search_local_sources',
        label: 'Research local documents & notes',
        requiresInternet: false,
        riskClass: 0,
        idempotencyKey: `${planId}_step_1`,
        status: 'pending',
      },
      {
        id: `${planId}_2`,
        stage: 'ANALYZE',
        tool: 'compare_options',
        label: 'Compare options, prices & trade-offs',
        requiresInternet: false,
        riskClass: 0,
        idempotencyKey: `${planId}_step_2`,
        status: 'pending',
      },
      {
        id: `${planId}_3`,
        stage: 'CREATE',
        tool: 'generate_report',
        label: 'Create structured report',
        requiresInternet: false,
        riskClass: 1,
        idempotencyKey: `${planId}_step_3`,
        status: 'pending',
      },
      {
        id: `${planId}_4`,
        stage: 'EXECUTE_VERIFY',
        tool: 'save_and_verify_report',
        label: 'Save report & confirm file exists',
        requiresInternet: false,
        riskClass: 1,
        idempotencyKey: `${planId}_step_4`,
        postcondition: 'file_exists',
        status: 'pending',
      },
    ];
  } else if (taskType === 'order_or_booking') {
    rawSteps = [
      {
        id: `${planId}_1`,
        stage: 'RESEARCH',
        tool: 'resolve_target_app_and_options',
        label: 'Resolve app & search options online',
        requiresInternet: true,
        riskClass: 0,
        idempotencyKey: `${planId}_step_1`,
        status: 'pending',
      },
      {
        id: `${planId}_2`,
        stage: 'ANALYZE',
        tool: 'select_matching_item',
        label: 'Select matching item & variant',
        requiresInternet: true,
        riskClass: 1,
        idempotencyKey: `${planId}_step_2`,
        status: 'pending',
      },
      {
        id: `${planId}_3`,
        stage: 'EXECUTE_VERIFY',
        tool: 'checkout_with_user_confirmation',
        label: 'Confirm order / booking with user gate',
        requiresInternet: true,
        riskClass: 3,
        idempotencyKey: `${planId}_step_3`,
        postcondition: 'order_or_handoff_confirmed',
        status: 'pending',
      },
    ];
  } else {
    rawSteps = [
      {
        id: `${planId}_1`,
        stage: 'PLAN',
        tool: 'prepare_task_plan',
        label: 'Break request into executable action',
        requiresInternet: false,
        riskClass: 0,
        idempotencyKey: `${planId}_step_1`,
        status: 'pending',
      },
      {
        id: `${planId}_2`,
        stage: 'EXECUTE_VERIFY',
        tool: 'execute_and_verify',
        label: 'Execute action & verify outcome',
        requiresInternet: false,
        riskClass: 1,
        idempotencyKey: `${planId}_step_2`,
        postcondition: 'action_verified',
        status: 'pending',
      },
    ];
  }

  return {
    id: planId,
    command,
    loop,
    taskType,
    currentStage: 'PLAN',
    requiresInternet,
    steps: rawSteps.slice(0, maxSteps),
    maxSteps,
    createdAt: Date.now(),
  };
}

/**
 * Executes a workflow plan step-by-step, enforcing:
 * 1. Network Pre-Flight Gate before any requiresInternet step (pausing in WAITING_FOR_NETWORK).
 * 2. Postcondition verification with up to 1 automatic retry on transient failure.
 */
export async function executeWorkflowPlan(
  plan: AgenticWorkflowPlan,
  stepExecutor: (step: WorkflowStep, plan: AgenticWorkflowPlan) => Promise<StepExecutionResult>,
  options: {
    networkChecker?: NetworkChecker;
    onStageChange?: (plan: AgenticWorkflowPlan) => void;
  } = {}
): Promise<WorkflowExecutionResult> {
  const networkChecker = options.networkChecker ?? DEFAULT_NETWORK_CHECKER;
  const workingSteps = plan.steps.map((s) => ({ ...s }));
  const workingPlan: AgenticWorkflowPlan = { ...plan, steps: workingSteps };

  for (const step of workingSteps) {
    if (step.status === 'completed') continue;

    if (step.requiresInternet && !checkNetworkPreFlight(networkChecker)) {
      step.status = 'waiting_network';
      workingPlan.currentStage = 'WAITING_FOR_NETWORK';
      workingPlan.offlinePrompt = buildOfflineNetworkMessage(workingPlan.command);
      options.onStageChange?.({ ...workingPlan, steps: workingSteps.map((s) => ({ ...s })) });
      return {
        plan: workingPlan,
        status: 'WAITING_FOR_NETWORK',
        summary: workingPlan.offlinePrompt,
        sources: [],
      };
    }

    step.status = 'running';
    workingPlan.currentStage = step.stage;
    workingPlan.offlinePrompt = undefined;
    options.onStageChange?.({ ...workingPlan, steps: workingSteps.map((s) => ({ ...s })) });

    let result = await stepExecutor(step, workingPlan);
    if ((!result.success || !result.verified) && !result.waitingForNetwork) {
      // One bounded retry using the same idempotencyKey
      result = await stepExecutor(step, workingPlan);
    }

    if (result.waitingForNetwork) {
      step.status = 'waiting_network';
      workingPlan.currentStage = 'WAITING_FOR_NETWORK';
      workingPlan.offlinePrompt = buildOfflineNetworkMessage(workingPlan.command);
      options.onStageChange?.({ ...workingPlan, steps: workingSteps.map((s) => ({ ...s })) });
      return {
        plan: workingPlan,
        status: 'WAITING_FOR_NETWORK',
        summary: workingPlan.offlinePrompt,
        sources: [],
      };
    }

    if (!result.success || !result.verified) {
      step.status = 'failed';
      workingPlan.currentStage = 'FAILED';
      options.onStageChange?.({ ...workingPlan, steps: workingSteps.map((s) => ({ ...s })) });
      return {
        plan: workingPlan,
        status: 'FAILED',
        summary: result.message || `Step "${step.label}" could not be verified.`,
        sources: [],
      };
    }

    step.status = 'completed';
  }

  workingPlan.currentStage = 'COMPLETED';
  options.onStageChange?.({ ...workingPlan, steps: workingSteps.map((s) => ({ ...s })) });

  return {
    plan: workingPlan,
    status: 'COMPLETED',
    summary: 'Task completed and verified.',
    sources: [],
  };
}
