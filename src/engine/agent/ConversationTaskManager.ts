import { CommandInterpreter } from './CommandInterpreter';
import { ExecutionRegistry } from './execution/ExecutionRegistry';
import type {
  ObservedUIItem,
  PersistentTaskContext,
  StructuredCommand,
  TaskDisposition,
} from './contracts/TaskContext';

export interface ContextualResolution {
  disposition: TaskDisposition;
  command: StructuredCommand;
  activeContext: PersistentTaskContext | null;
  pausedContext: PersistentTaskContext | null;
  resolvedItem?: ObservedUIItem;
  resolvedIndex?: number;
  clarificationQuestion?: string;
}

const APP_ALIASES: Record<string, string> = {
  yt: 'youtube',
  'youtube app': 'youtube',
  'google chrome': 'chrome',
  browser: 'chrome',
  'web browser': 'chrome',
};

function normalizeAppName(app?: string | null): string | undefined {
  if (!app) return undefined;
  const lower = app.trim().toLowerCase();
  return APP_ALIASES[lower] ?? lower;
}

/**
 * Classifies whether a new user utterance starts a new task, continues,
 * modifies, switches, cancels, or resumes a persistent task context,
 * and resolves contextual references against observed UI state.
 */
export class ConversationTaskManager {
  private static instance: ConversationTaskManager | null = null;
  private interpreter = CommandInterpreter.getInstance();
  private registry = ExecutionRegistry.getInstance();

  static getInstance(): ConversationTaskManager {
    if (!this.instance) {
      this.instance = new ConversationTaskManager();
    }
    return this.instance;
  }

  async evaluateCommand(
    utterance: string,
    options: { localModelAvailable?: boolean; signal?: AbortSignal } = {}
  ): Promise<ContextualResolution> {
    const activeContext = (await this.registry.getActiveTaskContext()) ?? null;
    const pausedContext = (await this.registry.getLatestPausedTaskContext()) ?? null;

    const command = await this.interpreter.interpret(utterance, {
      localModelAvailable: options.localModelAvailable,
      currentApp: activeContext?.currentApp ?? null,
      signal: options.signal,
    });

    if (command.intent === 'AMBIGUOUS') {
      return {
        disposition: 'CLARIFICATION_NEEDED',
        command,
        activeContext,
        pausedContext,
        clarificationQuestion:
          command.clarificationQuestion ?? 'Could you clarify what you would like me to do?',
      };
    }

    if (command.intent === 'STOP_CANCEL') {
      return {
        disposition: 'CANCELLATION',
        command,
        activeContext,
        pausedContext,
      };
    }

    if (command.intent === 'RESUME_TASK') {
      const requestedApp = normalizeAppName(command.app);
      if (pausedContext && (!requestedApp || normalizeAppName(pausedContext.currentApp) === requestedApp)) {
        return {
          disposition: 'RESUME',
          command,
          activeContext,
          pausedContext,
        };
      }
      if (activeContext && (!requestedApp || normalizeAppName(activeContext.currentApp) === requestedApp)) {
        return {
          disposition: 'CONTINUATION',
          command,
          activeContext,
          pausedContext,
        };
      }
      if (requestedApp) {
        return {
          disposition: activeContext ? 'CONTEXT_SWITCH' : 'NEW_TASK',
          command: { ...command, intent: 'OPEN_APP', app: requestedApp },
          activeContext,
          pausedContext,
        };
      }
      return {
        disposition: 'CLARIFICATION_NEEDED',
        command,
        activeContext,
        pausedContext,
        clarificationQuestion: 'There is no paused task to resume. What would you like me to open?',
      };
    }

    if (command.intent === 'OPEN_APP' || command.intent === 'SWITCH_APP') {
      const targetApp = normalizeAppName(command.app);
      const currentApp = normalizeAppName(activeContext?.currentApp);
      if (activeContext && targetApp && currentApp && targetApp !== currentApp) {
        if (pausedContext && normalizeAppName(pausedContext.currentApp) === targetApp) {
          return {
            disposition: 'RESUME',
            command,
            activeContext,
            pausedContext,
          };
        }
        return {
          disposition: 'CONTEXT_SWITCH',
          command: { ...command, app: targetApp },
          activeContext,
          pausedContext,
        };
      }
      if (activeContext && targetApp && currentApp === targetApp) {
        return {
          disposition: 'CONTINUATION',
          command: { ...command, app: targetApp },
          activeContext,
          pausedContext,
        };
      }
      return {
        disposition: 'NEW_TASK',
        command: { ...command, app: targetApp },
        activeContext,
        pausedContext,
      };
    }

    if (command.intent === 'MULTI_STEP') {
      return {
        disposition: 'NEW_TASK',
        command,
        activeContext,
        pausedContext,
      };
    }

    // Contextual continuation or modification within active task
    if (
      command.intent === 'PLAY_ITEM' ||
      command.intent === 'PLAY_NEXT' ||
      command.intent === 'PLAY_PREVIOUS' ||
      command.intent === 'SELECT_ITEM'
    ) {
      if (!activeContext) {
        return {
          disposition: 'CLARIFICATION_NEEDED',
          command,
          activeContext: null,
          pausedContext,
          clarificationQuestion:
            'Which app or search results are you referring to? Tell me what to search for first.',
        };
      }

      const resolved = this.resolveItemReference(command, activeContext);
      if (resolved.clarificationQuestion) {
        return {
          disposition: 'CLARIFICATION_NEEDED',
          command,
          activeContext,
          pausedContext,
          clarificationQuestion: resolved.clarificationQuestion,
        };
      }

      return {
        disposition: command.isModification ? 'MODIFICATION' : 'CONTINUATION',
        command,
        activeContext,
        pausedContext,
        resolvedItem: resolved.item,
        resolvedIndex: resolved.index,
      };
    }

    if (
      activeContext &&
      (command.intent === 'SEARCH' || command.intent === 'GO_BACK' || command.intent === 'SCROLL')
    ) {
      return {
        disposition: command.isModification ? 'MODIFICATION' : 'CONTINUATION',
        command: {
          ...command,
          app: command.app ?? activeContext.currentApp ?? undefined,
        },
        activeContext,
        pausedContext,
      };
    }

    return {
      disposition: 'NEW_TASK',
      command,
      activeContext,
      pausedContext,
    };
  }

  private resolveItemReference(
    command: StructuredCommand,
    context: PersistentTaskContext
  ): { item?: ObservedUIItem; index?: number; clarificationQuestion?: string } {
    const results = context.observedResults;
    let targetIndex: number | undefined;

    if (command.intent === 'PLAY_NEXT') {
      targetIndex = context.selectedResultIndex !== null ? context.selectedResultIndex + 1 : 0;
    } else if (command.intent === 'PLAY_PREVIOUS') {
      targetIndex = context.selectedResultIndex !== null ? context.selectedResultIndex - 1 : 0;
    } else if (command.ordinalIndex !== undefined) {
      targetIndex = command.ordinalIndex;
    } else {
      // "play it" / "play that"
      if (context.selectedResultIndex !== null) {
        targetIndex = context.selectedResultIndex;
      } else if (results.length === 1) {
        targetIndex = 0;
      } else {
        return {
          clarificationQuestion:
            results.length > 1
              ? `There are ${results.length} results visible. Which one should I play—the first, second, or third?`
              : 'I do not see any observed results yet. Should I search first?',
        };
      }
    }

    if (targetIndex < 0) {
      return {
        clarificationQuestion: 'You are already at the first item. Which result would you like?',
      };
    }

    if (results.length === 0) {
      // Allow deferred resolution after live screen observation if app is open & search was performed
      if (context.searchQuery) {
        return { index: targetIndex };
      }
      return {
        clarificationQuestion: 'No search results have been observed yet. What should I search for?',
      };
    }

    if (targetIndex >= results.length) {
      return {
        clarificationQuestion: `I only observed ${results.length} results on screen. Would you like me to scroll down or pick one of those?`,
      };
    }

    return {
      item: results[targetIndex],
      index: targetIndex,
    };
  }

  createNewContext(params: {
    taskId: string;
    sessionId: string;
    userGoal: string;
    app: string | null;
    packageName?: string | null;
    targetItemCount?: number;
    interruptedFromTaskId?: string | null;
  }): PersistentTaskContext {
    const now = Date.now();
    return {
      taskId: params.taskId,
      sessionId: params.sessionId,
      status: 'PLANNING',
      currentApp: params.app,
      currentPackageName: params.packageName ?? null,
      userGoal: params.userGoal,
      previousCommands: [params.userGoal],
      completedSteps: [],
      verifiedResults: [],
      searchQuery: null,
      observedResults: [],
      selectedResultIndex: null,
      selectedResultTitle: null,
      targetItemCount: params.targetItemCount ?? 1,
      playedItemIndices: [],
      playbackState: 'IDLE',
      lastObservedScreen: null,
      pendingAction: null,
      interruptedFromTaskId: params.interruptedFromTaskId ?? null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };
  }
}
