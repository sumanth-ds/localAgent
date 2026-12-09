import { PromptSanitizer } from '../ai/PromptSanitizer';
import { AppCapabilityRegistry } from './AppCapabilityRegistry';
import { AgentPlanner } from './AgentPlanner';
import { ConversationTaskManager } from './ConversationTaskManager';
import { TaskDecomposer } from './TaskDecomposer';
import { TaskCancellationPolicy } from './TaskCancellationPolicy';
import { TaskExecutionManager, type StepAdapterExecutor } from './TaskExecutionManager';
import { CapabilityResolver } from './capabilities/CapabilityResolver';
import { ActionAuthorizationService } from './security/ActionAuthorizationService';
import { ExecutionRegistry } from './execution/ExecutionRegistry';
import { IdempotencyManager } from './execution/IdempotencyManager';
import type { DistributionProfile, ExecutionMethod, NetworkRequirement, ProposedAction } from './contracts/AgentAction';
import type { AgentTask, VoiceInstructionRequest } from './contracts/AgentTask';
import type { ObservedUIItem, PersistentTaskContext } from './contracts/TaskContext';
import { AgentSessionCoordinator } from '../../services/AgentSessionCoordinator';

const STALE_OBSERVATION_MS = 10_000;

export interface VoiceInstructionOptions {
  distributionProfile: DistributionProfile;
  networkAllowed: boolean;
  grantedPermissions: Set<string>;
  localModelAvailable?: boolean;
  executor: StepAdapterExecutor;
  observeScreen?: () => Promise<{
    foregroundPackage: string;
    items: ObservedUIItem[];
    blockedByPolicy?: boolean;
  }>;
}

/**
 * Single authoritative entry point for all voice instructions (floating_icon and in_app_voice).
 * Integrates ConversationTaskManager, PersistentTaskContext, AgentPlanner, and TaskExecutionManager.
 * Never owns microphone capture or TTS playback.
 */
export class VoiceInstructionService {
  private static instance: VoiceInstructionService | null = null;
  private planner = AgentPlanner.getInstance();
  private taskManager = ConversationTaskManager.getInstance();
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
      return {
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

    // 1. Evaluate active in-flight task cancellation policy
    const activeTasks = this.registry.getActiveTasks();
    const activeTask = activeTasks[0];
    const policyDisposition = TaskCancellationPolicy.evaluateNewInstruction(activeTask, sanitizedTranscript);

    if (policyDisposition === 'CANCEL_ACTIVE' && activeTask) {
      const cancelResult = this.executionManager.requestCancellation({
        requestId: request.requestId,
        taskId: activeTask.taskId,
        cancellationToken: `cancel_${activeTask.taskId}`,
        reason: 'Cancelled by user instruction.',
      });
      const activeCtx = await this.registry.getActiveTaskContext();
      if (activeCtx) {
        await this.registry.saveTaskContext({ ...activeCtx, status: 'CANCELLED' });
      }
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

    // 2. Evaluate conversation continuity & contextual references
    const resolution = await this.taskManager.evaluateCommand(sanitizedTranscript, {
      localModelAvailable: options.localModelAvailable,
      signal: request.signal,
    });

    if (resolution.disposition === 'CLARIFICATION_NEEDED') {
      return {
        taskId,
        requestId: request.requestId,
        sessionId: request.sessionId,
        utteranceId: request.utteranceId,
        source: request.source,
        transcript: sanitizedTranscript,
        status: 'AWAITING_USER_INPUT',
        steps: [],
        createdAt: request.createdAt,
        updatedAt: Date.now(),
        summary: resolution.clarificationQuestion || 'Could you clarify what you would like me to do?',
      };
    }

    if (resolution.disposition === 'CANCELLATION') {
      if (resolution.activeContext) {
        await this.registry.saveTaskContext({
          ...resolution.activeContext,
          status: 'CANCELLED',
          previousCommands: [...resolution.activeContext.previousCommands, sanitizedTranscript],
        });
      }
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
        summary: 'Task cancelled.',
      };
    }

    // 3. Manage PersistentTaskContext lifecycle (NEW_TASK / CONTEXT_SWITCH / RESUME / CONTINUATION / MODIFICATION)
    let workingContext: PersistentTaskContext;
    if (resolution.disposition === 'CONTEXT_SWITCH' && resolution.activeContext) {
      await this.registry.saveTaskContext({
        ...resolution.activeContext,
        status: 'PAUSED',
      });
      workingContext = this.taskManager.createNewContext({
        taskId,
        sessionId: request.sessionId,
        userGoal: sanitizedTranscript,
        app: resolution.command.app ?? null,
        targetItemCount: resolution.command.targetCount ?? 1,
        interruptedFromTaskId: resolution.activeContext.taskId,
      });
    } else if (resolution.disposition === 'RESUME' && resolution.pausedContext) {
      if (resolution.activeContext && resolution.activeContext.taskId !== resolution.pausedContext.taskId) {
        await this.registry.saveTaskContext({
          ...resolution.activeContext,
          status: 'PAUSED',
        });
      }
      workingContext = {
        ...resolution.pausedContext,
        status: 'RESUMING',
        previousCommands: [...resolution.pausedContext.previousCommands, sanitizedTranscript],
      };
    } else if (
      (resolution.disposition === 'CONTINUATION' || resolution.disposition === 'MODIFICATION') &&
      resolution.activeContext
    ) {
      workingContext = {
        ...resolution.activeContext,
        status: 'PLANNING',
        previousCommands: [...resolution.activeContext.previousCommands, sanitizedTranscript],
      };
    } else {
      workingContext = this.taskManager.createNewContext({
        taskId,
        sessionId: request.sessionId,
        userGoal: sanitizedTranscript,
        app: resolution.command.app ?? null,
        targetItemCount: resolution.command.targetCount ?? 1,
      });
    }

    // 4. Live UI re-observation before selecting/playing if observations are missing or stale
    const needsItemSelection =
      resolution.command.intent === 'PLAY_ITEM' ||
      resolution.command.intent === 'PLAY_NEXT' ||
      resolution.command.intent === 'PLAY_PREVIOUS' ||
      resolution.command.intent === 'SELECT_ITEM';

    if (needsItemSelection && options.observeScreen && options.distributionProfile === 'direct') {
      const latestObsTime = workingContext.observedResults[0]?.observedAt ?? 0;
      const isStale = Date.now() - latestObsTime > STALE_OBSERVATION_MS;
      if (workingContext.observedResults.length === 0 || isStale) {
        const liveObs = await options.observeScreen();
        if (liveObs.items.length > 0) {
          workingContext.observedResults = liveObs.items;
          workingContext.lastObservedScreen = {
            packageName: liveObs.foregroundPackage || workingContext.currentPackageName || '',
            screenType: 'SEARCH_RESULTS',
            observedAt: Date.now(),
            itemCount: liveObs.items.length,
          };
        }
      }
    }

    // 5. Build ProposedActions from contextual resolution or AgentPlanner
    const proposedActions = await this.buildProposedActions(
      sanitizedTranscript,
      resolution,
      workingContext,
      options,
      request.signal
    );

    if (!proposedActions.success || proposedActions.actions.length === 0) {
      await this.registry.saveTaskContext({
        ...workingContext,
        status: proposedActions.awaitingInput ? 'AWAITING_USER_INPUT' : 'FAILED',
        lastError: proposedActions.reason,
      });
      return {
        taskId,
        requestId: request.requestId,
        sessionId: request.sessionId,
        utteranceId: request.utteranceId,
        source: request.source,
        transcript: sanitizedTranscript,
        status: proposedActions.awaitingInput ? 'AWAITING_USER_INPUT' : 'FAILED',
        steps: [],
        createdAt: request.createdAt,
        updatedAt: Date.now(),
        errorCode: proposedActions.errorCode,
        summary: proposedActions.reason || 'Could not understand instruction.',
      };
    }

    // 6. Authorize each action deterministically
    const authorizedActions = [];
    for (let i = 0; i < proposedActions.actions.length; i++) {
      const proposed = proposedActions.actions[i];
      const regCap = AppCapabilityRegistry.getInstance().getCapability(proposed.app as never);
      const preferredMethods: ExecutionMethod[] = proposed.proposedMethod
        ? [proposed.proposedMethod, 'ANDROID_INTENT', 'USER_MEDIATED_UI']
        : ['ANDROID_INTENT', 'NATIVE_DEVICE_API', 'USER_MEDIATED_UI'];
      const networkRequirement: NetworkRequirement =
        proposed.app === 'youtube' || proposed.app === 'whatsapp' || proposed.app === 'browser' || proposed.app === 'chrome'
          ? 'EXTERNAL_SERVICE'
          : 'LOCAL_ONLY';

      const capDecision = CapabilityResolver.resolve({
        spec: {
          app: proposed.app,
          operation: proposed.operation,
          preferredMethods,
          supportedProfiles: proposed.proposedMethod === 'ACCESSIBILITY' ? ['direct'] : ['play', 'direct'],
          networkRequirement,
          requiredPermissions: [],
        },
        distributionProfile: options.distributionProfile,
        networkAllowed: options.networkAllowed,
        grantedPermissions: options.grantedPermissions,
      });

      if (!capDecision.allowed || !capDecision.selectedMethod) {
        await this.registry.saveTaskContext({
          ...workingContext,
          status: 'FAILED',
          lastError: capDecision.reason,
        });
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

    // 7. Execute steps via TaskExecutionManager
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
      sessionCoord.setTaskStatus(false, executedTask.status === 'AWAITING_CONFIRMATION');

      // 8. Post-execution observation & persistent context update
      await this.updateContextPostExecution(workingContext, executedTask, resolution, options);
      return executedTask;
    } catch (err) {
      sessionCoord.setTaskStatus(false, false);
      throw err;
    }
  }

  private async buildProposedActions(
    sanitizedTranscript: string,
    resolution: Awaited<ReturnType<ConversationTaskManager['evaluateCommand']>>,
    workingContext: PersistentTaskContext,
    options: VoiceInstructionOptions,
    signal: AbortSignal
  ): Promise<{
    success: boolean;
    actions: ProposedAction[];
    awaitingInput?: boolean;
    errorCode?: 'LOCAL_MODEL_UNAVAILABLE' | 'UNRECOGNIZED_INSTRUCTION';
    reason?: string;
  }> {
    const cmd = resolution.command;
    const targetApp = cmd.app || workingContext.currentApp || 'google';

    if (resolution.disposition === 'RESUME' && workingContext.currentApp) {
      return {
        success: true,
        actions: [
          {
            app: workingContext.currentApp,
            operation: 'OPEN_APP',
            target: workingContext.currentApp,
            parameters: {},
            confidence: 0.96,
            proposedMethod: 'ANDROID_INTENT',
          },
        ],
      };
    }

    if (cmd.intent === 'SEARCH' && cmd.query) {
      const searchOperation = targetApp === 'youtube' ? 'SEARCH_VIDEO' : 'SEARCH_WEB';
      return {
        success: true,
        actions: [
          {
            app: targetApp,
            operation: searchOperation,
            target: cmd.query,
            parameters: { query: cmd.query },
            confidence: cmd.confidence,
            proposedMethod: 'ANDROID_INTENT',
          },
        ],
      };
    }

    if (
      cmd.intent === 'PLAY_ITEM' ||
      cmd.intent === 'PLAY_NEXT' ||
      cmd.intent === 'PLAY_PREVIOUS' ||
      cmd.intent === 'SELECT_ITEM'
    ) {
      const idx =
        resolution.resolvedIndex ??
        (cmd.intent === 'PLAY_NEXT'
          ? (workingContext.selectedResultIndex ?? -1) + 1
          : cmd.ordinalIndex ?? 0);
      const item = workingContext.observedResults[idx] ?? resolution.resolvedItem;

      if (!item && options.distributionProfile === 'direct') {
        return {
          success: false,
          actions: [],
          awaitingInput: true,
          reason:
            workingContext.observedResults.length === 0
              ? 'No items were observed on screen. What would you like me to search for?'
              : `I only see ${workingContext.observedResults.length} items. Which one should I select?`,
        };
      }

      const actions: ProposedAction[] = [];
      // If currently playing a video and user asks for next or modification, navigate back to results first
      if (workingContext.playbackState === 'PLAYING' && (cmd.intent === 'PLAY_NEXT' || cmd.isModification)) {
        actions.push({
          app: 'system',
          operation: 'BACK',
          parameters: {},
          confidence: 0.95,
          proposedMethod: 'ACCESSIBILITY',
        });
      }

      actions.push({
        app: targetApp,
        operation: 'SELECT_RESULT',
        target: item?.title ?? `item_${idx + 1}`,
        parameters: {
          index: idx,
          nodeId: item?.nodeId ?? '',
          title: item?.title ?? '',
        },
        confidence: 0.95,
        proposedMethod: 'ACCESSIBILITY',
      });

      return { success: true, actions };
    }

    if (cmd.intent === 'GO_BACK') {
      return {
        success: true,
        actions: [
          {
            app: 'system',
            operation: 'BACK',
            parameters: {},
            confidence: 1.0,
            proposedMethod: 'ACCESSIBILITY',
          },
        ],
      };
    }

    if (cmd.intent === 'SCROLL') {
      return {
        success: true,
        actions: [
          {
            app: 'system',
            operation: 'UI_SCROLL',
            parameters: { direction: cmd.direction === 'up' ? 'backward' : 'forward' },
            confidence: 1.0,
            proposedMethod: 'ACCESSIBILITY',
          },
        ],
      };
    }

    // Multi-step or general planner path
    const subCommands =
      cmd.subCommands && cmd.subCommands.length > 0
        ? cmd.subCommands
        : TaskDecomposer.splitInstruction(sanitizedTranscript);

    const planned: ProposedAction[] = [];
    for (const sub of subCommands) {
      const subCmd = await CommandInterpreterProxy.interpretSub(sub, targetApp, options.localModelAvailable, signal);
      if (subCmd.intent === 'OPEN_APP') {
        planned.push({
          app: subCmd.app || targetApp,
          operation: 'OPEN_APP',
          target: subCmd.app || targetApp,
          parameters: {},
          confidence: subCmd.confidence,
          proposedMethod: 'ANDROID_INTENT',
        });
      } else if (subCmd.intent === 'SEARCH' && subCmd.query) {
        planned.push({
          app: subCmd.app || targetApp,
          operation: 'SEARCH_VIDEO',
          target: subCmd.query,
          parameters: { query: subCmd.query },
          confidence: subCmd.confidence,
          proposedMethod: 'ANDROID_INTENT',
        });
      } else if (subCmd.intent === 'PLAY_ITEM') {
        planned.push({
          app: targetApp,
          operation: 'SELECT_RESULT',
          target: `item_${(subCmd.ordinalIndex ?? 0) + 1}`,
          parameters: { index: subCmd.ordinalIndex ?? 0, targetCount: subCmd.targetCount ?? 1 },
          confidence: subCmd.confidence,
          proposedMethod: 'ACCESSIBILITY',
        });
      } else {
        const fallback = await this.planner.proposeActions([sub], {
          localModelAvailable: options.localModelAvailable,
          signal,
        });
        if (!fallback.success) {
          return {
            success: false,
            actions: [],
            errorCode: fallback.errorCode,
            reason: fallback.reason,
          };
        }
        planned.push(...fallback.proposedActions);
      }
    }

    return { success: true, actions: planned };
  }

  private async updateContextPostExecution(
    ctx: PersistentTaskContext,
    task: AgentTask,
    resolution: Awaited<ReturnType<ConversationTaskManager['evaluateCommand']>>,
    options: VoiceInstructionOptions
  ): Promise<void> {
    const completed = [...ctx.completedSteps];
    const verified = [...ctx.verifiedResults];

    for (const step of task.steps) {
      if ((step.action.operation === 'SELECT_RESULT' || step.action.operation === 'PLAY_ITEM') && step.status !== 'COMPLETED') {
        ctx.playbackState = 'UNKNOWN';
      }
      if (step.status === 'COMPLETED' && step.result) {
        completed.push(`${step.action.app}:${step.action.operation}`);
        if (step.result.verified) {
          verified.push(step.result.message);
        }
        if (step.action.operation === 'SEARCH_VIDEO' || step.action.operation === 'SEARCH') {
          ctx.searchQuery = String(step.action.parameters.query || step.action.target || ctx.searchQuery || '');
          if (options.observeScreen && options.distributionProfile === 'direct') {
            const obs = await options.observeScreen();
            if (obs.items.length > 0) {
              ctx.observedResults = obs.items;
              ctx.lastObservedScreen = {
                packageName: obs.foregroundPackage || ctx.currentPackageName || '',
                screenType: 'SEARCH_RESULTS',
                observedAt: Date.now(),
                itemCount: obs.items.length,
              };
            }
          }
        }
        if (step.action.operation === 'SELECT_RESULT' || step.action.operation === 'PLAY_ITEM') {
          const idx = typeof step.action.parameters.index === 'number' ? step.action.parameters.index : 0;
          ctx.selectedResultIndex = idx;
          ctx.selectedResultTitle =
            (step.action.parameters.title as string) || ctx.observedResults[idx]?.title || step.action.target || null;
          ctx.playbackState = step.result.verified ? 'PLAYING' : 'UNKNOWN';
          if (step.result.verified && !ctx.playedItemIndices.includes(idx)) {
            ctx.playedItemIndices.push(idx);
          }
        }
        if (step.action.operation === 'OPEN_APP' || step.action.operation === 'SWITCH_APP') {
          ctx.currentApp = step.action.app;
          ctx.currentPackageName = step.action.packageName ?? ctx.currentPackageName;
        }
      }
    }

    // Keep context alive in WAITING_FOR_USER_COMMAND after incremental/multi-step turns
    const nextStatus =
      task.status === 'AWAITING_CONFIRMATION'
        ? 'AWAITING_CONFIRMATION'
        : task.status === 'FAILED'
          ? 'WAITING_FOR_USER_COMMAND'
          : resolution.command.intent === 'STOP_CANCEL'
            ? 'CANCELLED'
            : 'WAITING_FOR_USER_COMMAND';

    await this.registry.saveTaskContext({
      ...ctx,
      status: nextStatus,
      completedSteps: completed,
      verifiedResults: verified,
      lastError: task.status === 'FAILED' ? task.summary ?? 'Step failed' : null,
    });
  }
}

class CommandInterpreterProxy {
  static async interpretSub(
    sub: string,
    currentApp: string,
    localModelAvailable: boolean | undefined,
    signal: AbortSignal
  ) {
    const { CommandInterpreter } = await import('./CommandInterpreter');
    return CommandInterpreter.getInstance().interpret(sub, {
      currentApp,
      localModelAvailable,
      signal,
    });
  }
}
