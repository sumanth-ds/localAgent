import { BaseSkill } from './BaseSkill';
import type { SkillActionResult, SkillId } from '../../types/skills';
import { executeWorkflow, type WorkflowStep } from './WorkflowExecutor';
import { useSettingsStore } from '../../state/useSettingsStore';
import { AgentPlanner } from '../agent/AgentPlanner';
import { ScreenAgentLoop } from '../agent/ScreenAgentLoop';
import { NativeScreenPerceptionAdapter } from '../agent/NativeScreenPerceptionAdapter';
import { z } from 'zod';

const FlexibleOrchestratorSchema = z.object({
  workflow: z.string().optional(),
  task: z.string().optional(),
  prompt: z.string().optional(),
  command: z.string().optional(),
  query: z.string().optional(),
  steps: z
    .array(
      z.object({
        id: z.string(),
        skillId: z.string(),
        action: z.string(),
        params: z.record(z.unknown()).default({}),
        dependsOn: z.array(z.string()).default([]),
      })
    )
    .optional(),
});

export class AgentOrchestratorSkill extends BaseSkill<z.infer<typeof FlexibleOrchestratorSchema>> {
  id = 'agent_orchestrator' as const;
  name = 'AI Agent Orchestrator';
  description = 'Executes multi-step local skill workflows in dependency order without cloud dependencies.';
  category = 'intelligence' as const;
  supportedActions = ['orchestrate', 'decompose_workflow'];
  requiredPermissions = [];
  securityTier = 2 as const;
  schema = FlexibleOrchestratorSchema;

  protected async handleAction(
    _action: string,
    params: z.infer<typeof FlexibleOrchestratorSchema>,
    context?: import('../../types/tools').ToolContext,
  ): Promise<SkillActionResult> {
    const { SkillRegistry } = await import('./SkillRegistry');
    const registry = SkillRegistry.getInstance();

    const rawInstruction = (params.task || params.prompt || params.command || params.query || params.workflow || '').trim();
    const workflowTitle = params.workflow || rawInstruction || 'Multi-Step Workflow';
    let steps: WorkflowStep[] | undefined = params.steps as WorkflowStep[] | undefined;

    if ((!steps || steps.length === 0) && rawInstruction) {
      const { RuntimeFactory } = await import('../ai/RuntimeFactory');
      const runtime = RuntimeFactory.getRuntime();

      // 1. Prefer AI model planning when a local model is loaded
      if (runtime.isReady()) {
        const capabilities = registry
          .getAllSkills()
          .filter((s) => s.id !== 'agent_orchestrator')
          .map((s) => `${s.id}: [${s.supportedActions.join(', ')}]`)
          .join('; ');
        const planPrompt = [
          `Available tools: ${capabilities}`,
          `User instruction: ${JSON.stringify(rawInstruction)}`,
          'Break this into sequential tool steps. Return ONLY JSON array: [{"id":"step_1","skillId":string,"action":string,"params":object,"dependsOn":[]}]. If this requires driving another app UI directly (like YouTube or Maps), return [].',
        ].join('\n');
        try {
          const llmRaw = await runtime.generate(planPrompt, { maxTokens: 280 });
          const match = llmRaw.match(/\[[\s\S]*\]/);
          if (match) {
            const parsedSteps = z
              .array(
                z.object({
                  id: z.string(),
                  skillId: z.string(),
                  action: z.string(),
                  params: z.record(z.unknown()).default({}),
                  dependsOn: z.array(z.string()).default([]),
                })
              )
              .safeParse(JSON.parse(match[0]));
            if (parsedSteps.success && parsedSteps.data.length > 0) {
              steps = parsedSteps.data.filter(
                (s) => s.skillId !== 'agent_orchestrator' && Boolean(registry.getSkill(s.skillId as SkillId))
              ) as WorkflowStep[];
            }
          }
        } catch {
          // Fall through to ScreenAgentLoop / Intent classification
        }
      }

      // 2. If not mapped to internal tools, delegate to live ScreenAgentLoop if Accessibility is active
      if (!steps || steps.length === 0) {
        const screenAdapter = new NativeScreenPerceptionAdapter();
        if (screenAdapter.isAccessibilityAvailable()) {
          const loopResult = await new ScreenAgentLoop().run(rawInstruction, screenAdapter);
          return {
            success: loopResult.success,
            message: loopResult.message,
            data: loopResult,
          };
        }
      }

      // 3. Offline fallback when no LLM or Accessibility is active: intent classification
      if (!steps || steps.length === 0) {
        const subCommands = rawInstruction
          .split(/\s+(?:and then|then)\s+|\s*;\s*/i)
          .map((s) => s.trim())
          .filter(Boolean);

        const autoSteps: WorkflowStep[] = [];
        for (let i = 0; i < subCommands.length; i++) {
          const sub = subCommands[i];
          const classified = registry.classifyIntent(sub);
          if (classified && classified.skillId !== 'agent_orchestrator') {
            autoSteps.push({
              id: `step_${i + 1}`,
              skillId: classified.skillId,
              action: classified.action,
              params: classified.params,
              dependsOn: autoSteps.length > 0 ? [autoSteps[autoSteps.length - 1].id] : [],
            });
            continue;
          }

          const planned = await AgentPlanner.getInstance().proposeActions([sub]);
          if (planned.success && planned.proposedActions.length > 0) {
            const act = planned.proposedActions[0];
            const candidateSkill = act.app as SkillId;
            if (registry.getSkill(candidateSkill) && candidateSkill !== 'agent_orchestrator') {
              autoSteps.push({
                id: `step_${i + 1}`,
                skillId: candidateSkill,
                action: act.operation.toLowerCase(),
                params: { ...act.parameters, target: act.target },
                dependsOn: autoSteps.length > 0 ? [autoSteps[autoSteps.length - 1].id] : [],
              });
            }
          }
        }
        if (autoSteps.length > 0) {
          steps = autoSteps;
        }
      }
    }

    if (!steps || steps.length === 0) {
      return {
        success: false,
        message: 'Could not decompose that task into executable steps. Try phrasing each action clearly (e.g. "Check battery level and summarize notifications").',
        suggestedFollowUp: 'Provide step definitions or clear action commands.',
        error: 'MISSING_STEPS',
      };
    }

    const workflowPayload = {
      workflow: workflowTitle,
      steps,
    };

    return executeWorkflow(
      workflowPayload,
      {
        getSkill: (id) => registry.getSkill(id),
        executeSkill: (id, action, stepParams, stepContext) =>
          registry.executeSkill(id, action, stepParams, stepContext),
        canRunWithoutConfirmation: (id) => {
          const permissionKey =
            id === 'whatsapp' || id === 'phone' || id === 'sms' || id === 'device_commands'
              ? id === 'device_commands'
                ? 'system'
                : id
              : null;
          if (!permissionKey) return true;
          return useSettingsStore.getState().appPermissions[permissionKey] === 'FULL';
        },
      },
      context || { sessionId: `workflow-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: true }
    );
  }
}
