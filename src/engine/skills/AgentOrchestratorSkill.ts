import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { executeWorkflow, WorkflowSchema, type WorkflowStep } from './WorkflowExecutor';
import { useSettingsStore } from '../../state/useSettingsStore';
import { z } from 'zod';

const FlexibleOrchestratorSchema = z.object({
  workflow: z.string().optional(),
  task: z.string().optional(),
  prompt: z.string().optional(),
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

    const workflowTitle = params.workflow || params.task || params.prompt || 'Multi-Step Workflow';
    const steps = params.steps;

    if (!steps || steps.length === 0) {
      return {
        success: false,
        message: 'Please provide workflow steps with skillId, action, and parameters to execute.',
        suggestedFollowUp: 'Provide step definitions in JSON format.',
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
