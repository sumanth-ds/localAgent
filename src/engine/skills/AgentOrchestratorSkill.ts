import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { executeWorkflow, WorkflowSchema } from './WorkflowExecutor';
import { useSettingsStore } from '../../state/useSettingsStore';

export class AgentOrchestratorSkill extends BaseSkill<ReturnType<typeof WorkflowSchema.parse>> {
  id = 'agent_orchestrator' as const;
  name = 'AI Agent Orchestrator';
  description = 'Executes up to eight validated local skill steps in dependency order. Destructive or confirmation-required steps must be run separately.';
  category = 'intelligence' as const;
  supportedActions = ['orchestrate', 'decompose_workflow'];
  requiredPermissions = [];
  securityTier = 2 as const;
  schema = WorkflowSchema;

  protected async handleAction(
    _action: string,
    params: ReturnType<typeof WorkflowSchema.parse>,
    context?: import('../../types/tools').ToolContext,
  ): Promise<SkillActionResult> {
    const { SkillRegistry } = await import('./SkillRegistry');
    const registry = SkillRegistry.getInstance();
    return executeWorkflow(params, {
      getSkill: (id) => registry.getSkill(id),
      executeSkill: (id, action, stepParams, stepContext) =>
        registry.executeSkill(id, action, stepParams, stepContext),
      canRunWithoutConfirmation: (id) => {
        const permissionKey = id === 'whatsapp' || id === 'phone' || id === 'sms' || id === 'device_commands'
          ? id === 'device_commands' ? 'system' : id
          : null;
        if (!permissionKey) return true;
        return useSettingsStore.getState().appPermissions[permissionKey] === 'FULL';
      },
    }, context || { sessionId: `workflow-${Date.now()}`, timestamp: Date.now(), isConfirmedByUser: false });
  }
}
