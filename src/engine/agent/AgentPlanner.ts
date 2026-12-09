import { DeterministicActionParser } from './DeterministicActionParser';
import { IntentRouter } from './IntentRouter';
import { AppCapabilityRegistry } from './AppCapabilityRegistry';
import { RuntimeFactory } from '../ai/RuntimeFactory';
import type { ProposedAction } from './contracts/AgentAction';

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

      const prompt = `Capabilities: ${capabilities}\nInstruction: "${cmd}"\nReturn JSON {"app":string,"operation":string,"target":string|null,"parameters":object}.`;
      try {
        const output = await runtime.generate(prompt, { maxTokens: 120, signal: options.signal });
        const match = output.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]) as {
            app?: string;
            operation?: string;
            target?: string | null;
            parameters?: Record<string, unknown>;
          };
          if (parsed.app && parsed.operation) {
            proposed.push({
              app: String(parsed.app).toLowerCase(),
              operation: String(parsed.operation).toUpperCase(),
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
}
