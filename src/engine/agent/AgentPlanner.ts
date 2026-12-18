import { z } from 'zod';
import { DeterministicActionParser } from './DeterministicActionParser';
import { IntentRouter } from './IntentRouter';
import { AppCapabilityRegistry } from './AppCapabilityRegistry';
import { RuntimeFactory } from '../ai/RuntimeFactory';
import { PromptSanitizer } from '../ai/PromptSanitizer';
import type { ProposedAction } from './contracts/AgentAction';

const PlannedActionSchema = z.object({
  app: z.string().min(1),
  operation: z.string().min(1),
  target: z.string().nullable().optional(),
  parameters: z.record(z.unknown()).optional(),
});

const ScreenActionSchema = z.object({
  action: z.enum(['CLICK', 'TYPE', 'SCROLL', 'SWIPE', 'BACK', 'HOME', 'DONE', 'FAIL']),
  nodeId: z.string().optional(),
  resourceId: z.string().optional(),
  targetText: z.string().optional(),
  text: z.string().optional(),
  direction: z.enum(['forward', 'backward', 'up', 'down', 'left', 'right']).optional(),
  reason: z.string().optional(),
  requiresConfirmation: z.boolean().optional(),
});

export type ScreenStepProposal = z.infer<typeof ScreenActionSchema>;

export interface PlannerResult {
  success: boolean;
  proposedActions: ProposedAction[];
  errorCode?: 'LOCAL_MODEL_UNAVAILABLE' | 'UNRECOGNIZED_INSTRUCTION';
  reason?: string;
}

/**
 * Untrusted action proposer.
 * Proposes typed actions from natural-language instructions using deterministic fast-paths
 * and local-only LLM planning. Never authorizes execution and never falls back to cloud.
 */
export class AgentPlanner {
  private static instance: AgentPlanner | null = null;

  static getInstance(): AgentPlanner {
    if (!this.instance) {
      this.instance = new AgentPlanner();
    }
    return this.instance;
  }

  async proposeActions(
    subCommands: string[],
    options: { localModelAvailable?: boolean; signal?: AbortSignal } = {}
  ): Promise<PlannerResult> {
    const proposed: ProposedAction[] = [];

    for (const cmd of subCommands) {
      if (options.signal?.aborted) {
        return { success: false, proposedActions: [], reason: 'Planning aborted.' };
      }

      const deterministic = DeterministicActionParser.parse(cmd);
      if (deterministic) {
        proposed.push({
          app: deterministic.action === 'OPEN_APP' ? (deterministic.target || 'system').toLowerCase() : 'system',
          operation: deterministic.action,
          target: deterministic.target,
          parameters: deterministic.parameters ?? {},
          confidence: deterministic.confidence ?? 0.95,
          proposedMethod: deterministic.action === 'OPEN_APP' ? 'ANDROID_INTENT' : 'NATIVE_DEVICE_API',
        });
        continue;
      }

      const routed = IntentRouter.getInstance().parseIntent(cmd);
      if (routed?.actionPayload) {
        proposed.push({
          app: routed.actionPayload.app,
          operation: routed.actionPayload.action.toUpperCase(),
          target: routed.actionPayload.details.contact || routed.actionPayload.details.query || routed.actionPayload.details.url,
          parameters: { ...routed.actionPayload.details },
          confidence: 0.9,
          proposedMethod: 'ANDROID_INTENT',
        });
        continue;
      }

      // Check local model availability — zero automatic cloud fallback
      const runtime = RuntimeFactory.getRuntime();
      const modelReady =
        options.localModelAvailable !== undefined
          ? options.localModelAvailable
          : runtime.isReady();

      if (!modelReady) {
        return {
          success: false,
          proposedActions: [],
          errorCode: 'LOCAL_MODEL_UNAVAILABLE',
          reason: 'Local AI model is unavailable. Cloud fallback is disabled to protect privacy.',
        };
      }

      // Dynamic capability summary from AppCapabilityRegistry (no hardcoded app names)
      const capabilities = AppCapabilityRegistry.getInstance()
        .getAllCapabilities()
        .map((c) => `${c.id}: [${c.supportedActions.join(', ')}]`)
        .join('; ');

      const sanitizedCmd = PromptSanitizer.sanitizeUserInput(cmd).sanitized;
      const prompt = `Capabilities: ${capabilities}\nInstruction: ${JSON.stringify(sanitizedCmd)}\nReturn JSON {"app":string,"operation":string,"target":string|null,"parameters":object}.`;
      try {
        const output = await runtime.generate(prompt, { maxTokens: 120, signal: options.signal });
        const match = output.match(/\{[\s\S]*\}/);
        if (match) {
          const parsedResult = PlannedActionSchema.safeParse(JSON.parse(match[0]));
          if (parsedResult.success) {
            const parsed = parsedResult.data;
            proposed.push({
              app: parsed.app.toLowerCase(),
              operation: parsed.operation.toUpperCase(),
              target: parsed.target ?? undefined,
              parameters: parsed.parameters ?? {},
              confidence: 0.75,
            });
            continue;
          }
        }
      } catch {
        // Fall through to unrecognized
      }

      return {
        success: false,
        proposedActions: [],
        errorCode: 'UNRECOGNIZED_INSTRUCTION',
        reason: `Could not plan a supported action for: "${cmd}".`,
      };
    }

    return { success: true, proposedActions: proposed };
  }

  /**
   * Proposes the next atomic UI automation step from a normalized Accessibility UI tree.
   * Sanitizes user goal and validates the JSON proposal with Zod.
   */
  async proposeNextScreenAction(
    goal: string,
    uiTreeJson: string,
    history: string[],
    options: { localModelAvailable?: boolean; signal?: AbortSignal } = {}
  ): Promise<{ success: boolean; step?: ScreenStepProposal; errorCode?: string; reason?: string }> {
    if (options.signal?.aborted) {
      return { success: false, reason: 'Screen planning aborted.' };
    }

    const runtime = RuntimeFactory.getRuntime();
    const modelReady =
      options.localModelAvailable !== undefined ? options.localModelAvailable : runtime.isReady();
    if (!modelReady) {
      return {
        success: false,
        errorCode: 'LOCAL_MODEL_UNAVAILABLE',
        reason: 'Local AI model is unavailable for screen-aware planning.',
      };
    }

    const sanitizedGoal = PromptSanitizer.sanitizeUserInput(goal).sanitized;
    const trimmedTree = uiTreeJson.slice(0, 6000);
    const recentHistory = history.slice(-5).join(' -> ');

    const prompt = [
      `Goal: ${JSON.stringify(sanitizedGoal)}`,
      recentHistory ? `Previous steps: ${recentHistory}` : '',
      `Screen UI JSON: ${trimmedTree}`,
      'Return ONLY JSON: {"action":"CLICK"|"TYPE"|"SCROLL"|"SWIPE"|"BACK"|"HOME"|"DONE"|"FAIL","nodeId":string,"resourceId":string,"targetText":string,"text":string,"direction":"forward"|"backward"|"up"|"down","requiresConfirmation":boolean,"reason":string}.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const output = await runtime.generate(prompt, { maxTokens: 160, signal: options.signal });
      const match = output.match(/\{[\s\S]*\}/);
      if (!match) {
        return { success: false, reason: 'No JSON action returned by local model.' };
      }
      const parsed = ScreenActionSchema.safeParse(JSON.parse(match[0]));
      if (!parsed.success) {
        return { success: false, reason: 'Model returned invalid screen action schema.' };
      }
      return { success: true, step: parsed.data };
    } catch (err) {
      return {
        success: false,
        reason: err instanceof Error ? err.message : 'Screen planning failed.',
      };
    }
  }
}
