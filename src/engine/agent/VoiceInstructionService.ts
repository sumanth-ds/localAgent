import { PromptSanitizer } from '../ai/PromptSanitizer';
import { AppCapabilityRegistry } from './AppCapabilityRegistry';
import { AgentPlanner } from './AgentPlanner';
import { TaskDecomposer } from './TaskDecomposer';
import { TaskCancellationPolicy } from './TaskCancellationPolicy';
import { TaskExecutionManager, type StepAdapterExecutor } from './TaskExecutionManager';
import { CapabilityResolver } from './capabilities/CapabilityResolver';
import { ActionAuthorizationService } from './security/ActionAuthorizationService';
import { ExecutionRegistry } from './execution/ExecutionRegistry';
import { IdempotencyManager } from './execution/IdempotencyManager';
import type { DistributionProfile, ExecutionMethod, NetworkRequirement } from './contracts/AgentAction';
import type { AgentTask, VoiceInstructionRequest } from './contracts/AgentTask';
import { AgentSessionCoordinator } from '../../services/AgentSessionCoordinator';

export interface VoiceInstructionOptions {
  distributionProfile: DistributionProfile;
  networkAllowed: boolean;
  grantedPermissions: Set<string>;
  localModelAvailable?: boolean;
  executor: StepAdapterExecutor;
}

/**
 * Single authoritative entry point for all voice instructions (floating_icon and in_app_voice).
 * Never owns microphone capture or TTS playback.
 */
export class VoiceInstructionService {
  private static instance: VoiceInstructionService | null = null;
  private planner = AgentPlanner.getInstance();
  private executionManager = TaskExecutionManager.getInstance();
  private registry = ExecutionRegistry.getInstance();
  private idempotency = IdempotencyManager.getInstance();

  static getInstance(): VoiceInstructionService {
    if (!this.instance) {
      this.instance = new VoiceInstructionService();
    }
    return this.instance;
  }

  async processInstruction(
    request: VoiceInstructionRequest,
    options: VoiceInstructionOptions
  ): Promise<AgentTask> {
    const taskId = `task_${request.requestId}`;
    const sanitizedTranscript = PromptSanitizer.sanitizeUserInput(request.transcript).sanitized.trim();

    if (!sanitizedTranscript) {
      const emptyTask: AgentTask = {
        taskId,
        requestId: request.requestId,
        sessionId: request.sessionId,
        utteranceId: request.utteranceId,
        source: request.source,
        transcript: '',
        status: 'FAILED',
        steps: [],
        createdAt: request.createdAt,
        updatedAt: Date.now(),
        summary: 'No instruction provided.',
      };
      return emptyTask;
    }

    if (this.idempotency.isDuplicateTranscript(request.sessionId, request.utteranceId, sanitizedTranscript, request.createdAt)) {
      return {
        taskId,
        requestId: request.requestId,
        sessionId: request.sessionId,
        utteranceId: request.utteranceId,
        source: request.source,
        transcript: sanitizedTranscript,
        status: 'CANCELLED',
        steps: [],
        createdAt: request.createdAt,
        updatedAt: Date.now(),
        summary: 'Duplicate STT transcript ignored.',
      };
    }

    const activeTasks = this.registry.getActiveTasks();
    const activeTask = activeTasks[0];
    const disposition = TaskCancellationPolicy.evaluateNewInstruction(activeTask, sanitizedTranscript);

    if (disposition === 'CANCEL_ACTIVE' && activeTask) {
      const cancelResult = this.executionManager.requestCancellation({
        requestId: request.requestId,
        taskId: activeTask.taskId,
        cancellationToken: `cancel_${activeTask.taskId}`,
        reason: 'Cancelled by user instruction.',
      });
      return {
        taskId,
        requestId: request.requestId,
        sessionId: request.sessionId,
        utteranceId: request.utteranceId,
        source: request.source,
        transcript: sanitizedTranscript,
        status: 'CANCELLED',
        steps: [],
        createdAt: request.createdAt,
        updatedAt: Date.now(),
        summary: `Cancellation outcome: ${cancelResult.outcome}`,
      };
    }

    const subCommands = TaskDecomposer.splitInstruction(sanitizedTranscript);
    const plan = await this.planner.proposeActions(subCommands, {
      localModelAvailable: options.localModelAvailable,
      signal: request.signal,
    });

    if (!plan.success || plan.proposedActions.length === 0) {
      return {
        taskId,
        requestId: request.requestId,
        sessionId: request.sessionId,
        utteranceId: request.utteranceId,
        source: request.source,
        transcript: sanitizedTranscript,
        status: 'FAILED',
        steps: [],
        createdAt: request.createdAt,
        updatedAt: Date.now(),
        errorCode: plan.errorCode,
        summary: plan.reason || 'Could not understand instruction.',
      };
    }

    const authorizedActions = [];
    for (let i = 0; i < plan.proposedActions.length; i++) {
      const proposed = plan.proposedActions[i];
      const regCap = AppCapabilityRegistry.getInstance().getCapability(proposed.app as never);
      const preferredMethods: ExecutionMethod[] = proposed.proposedMethod
        ? [proposed.proposedMethod, 'ANDROID_INTENT', 'USER_MEDIATED_UI']
        : ['ANDROID_INTENT', 'NATIVE_DEVICE_API', 'USER_MEDIATED_UI'];
      const networkRequirement: NetworkRequirement =
        proposed.app === 'youtube' || proposed.app === 'whatsapp' || proposed.app === 'browser'
          ? 'EXTERNAL_SERVICE'
          : 'LOCAL_ONLY';

      const capDecision = CapabilityResolver.resolve({
        spec: {
          app: proposed.app,
          operation: proposed.operation,
          preferredMethods,
          supportedProfiles: ['play', 'direct'],
          networkRequirement,
          requiredPermissions: [],
        },
        distributionProfile: options.distributionProfile,
        networkAllowed: options.networkAllowed,
        grantedPermissions: options.grantedPermissions,
      });

      if (!capDecision.allowed || !capDecision.selectedMethod) {
        return {
          taskId,
          requestId: request.requestId,
          sessionId: request.sessionId,
          utteranceId: request.utteranceId,
          source: request.source,
          transcript: sanitizedTranscript,
          status: 'FAILED',
          steps: [],
          createdAt: request.createdAt,
          updatedAt: Date.now(),
          errorCode: 'CAPABILITY_DENIED',
          summary: capDecision.reason || 'Operation denied by capability policy.',
        };
      }

      const auth = ActionAuthorizationService.evaluate({
        actionId: `act_${i + 1}_${request.requestId}`,
        proposed,
        selectedMethod: capDecision.selectedMethod,
        networkRequirement,
        distributionProfile: options.distributionProfile,
        networkAllowed: options.networkAllowed,
        packageName: regCap?.packageName,
      });

      if (!auth.allowed || !auth.action) {
        return {
          taskId,
          requestId: request.requestId,
          sessionId: request.sessionId,
          utteranceId: request.utteranceId,
          source: request.source,
          transcript: sanitizedTranscript,
          status: 'FAILED',
          steps: [],
          createdAt: request.createdAt,
          updatedAt: Date.now(),
          errorCode: 'AUTHORIZATION_DENIED',
          summary: auth.reason || 'Operation denied by authorization policy.',
        };
      }

      authorizedActions.push(auth.action);
    }

    const steps = TaskDecomposer.buildSteps(request.utteranceId, authorizedActions);
    const task: AgentTask = {
      taskId,
      requestId: request.requestId,
      sessionId: request.sessionId,
      utteranceId: request.utteranceId,
      source: request.source,
      transcript: sanitizedTranscript,
      status: 'PLANNING',
      steps,
      createdAt: request.createdAt,
      updatedAt: Date.now(),
    };

    const sessionCoord = AgentSessionCoordinator.getInstance();
    sessionCoord.setTaskStatus(true, false);
    try {
      const executedTask = await this.executionManager.executeTask(
        task,
        {
          schemaVersion: 1,
          requestId: request.requestId,
          sessionId: request.sessionId,
          distributionProfile: options.distributionProfile,
          networkAllowed: options.networkAllowed,
          cancellationToken: `cancel_${taskId}`,
          signal: request.signal,
        },
        options.executor
      );
      sessionCoord.setTaskStatus(
        false,
        executedTask.status === 'AWAITING_CONFIRMATION'
      );
      return executedTask;
    } catch (err) {
      sessionCoord.setTaskStatus(false, false);
      throw err;
    }
  }
}
