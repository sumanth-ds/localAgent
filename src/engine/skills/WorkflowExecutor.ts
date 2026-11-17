import { z } from 'zod';
import type { SkillId, SkillActionResult } from '../../types/skills';
import type { SecurityTier, ToolContext } from '../../types/tools';
import { requiresSkillActionConfirmation } from '../security/ConfirmationPolicy';

const WorkflowStepSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/),
  skillId: z.string().min(1),
  action: z.string().min(1),
  params: z.record(z.unknown()).default({}),
  dependsOn: z.array(z.string()).default([]),
});

export const WorkflowSchema = z.object({
  workflow: z.string().trim().min(1),
  steps: z.array(WorkflowStepSchema).min(1).max(8),
});

export type WorkflowStep = z.infer<typeof WorkflowStepSchema>;

export interface WorkflowSkillAdapter {
  getSkill(id: SkillId): { supportedActions: string[]; securityTier: SecurityTier } | undefined;
  executeSkill(
    id: SkillId,
    action: string,
    params: Record<string, unknown>,
    context: ToolContext
  ): Promise<SkillActionResult>;
  canRunWithoutConfirmation(id: SkillId): boolean;
}

export async function executeWorkflow(
  input: z.infer<typeof WorkflowSchema>,
  adapter: WorkflowSkillAdapter,
  context: ToolContext
): Promise<SkillActionResult> {
  const parsed = WorkflowSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: `Invalid workflow: ${parsed.error.issues[0]?.message || 'check the step definitions.'}`,
      error: 'INVALID_WORKFLOW',
    };
  }
  const steps = parsed.data.steps;
  const byId = new Map(steps.map((step) => [step.id, step]));
  if (byId.size !== steps.length) {
    return {
      success: false,
      message: 'Workflow step IDs must be unique. No steps were run.',
      error: 'INVALID_WORKFLOW',
    };
  }

  for (const step of steps) {
    if (
      step.dependsOn.includes(step.id) ||
      step.dependsOn.some((dependency) => !byId.has(dependency))
    ) {
      return {
        success: false,
        message: `Step "${step.id}" has a missing or invalid dependency. No steps were run.`,
        error: 'INVALID_WORKFLOW',
      };
    }
  }

  const ordered: WorkflowStep[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): boolean => {
    if (visiting.has(id)) return false;
    if (visited.has(id)) return true;
    visiting.add(id);
    const step = byId.get(id);
    if (!step || !step.dependsOn.every(visit)) return false;
    visiting.delete(id);
    visited.add(id);
    ordered.push(step);
    return true;
  };
  if (!steps.every((step) => visit(step.id))) {
    return {
      success: false,
      message: 'Workflow dependencies contain a cycle. No steps were run.',
      error: 'INVALID_WORKFLOW',
    };
  }

  for (const step of ordered) {
    const skillId = step.skillId as SkillId;
    const skill = adapter.getSkill(skillId);
    if (
      !skill ||
      skillId === 'agent_orchestrator' ||
      !skill.supportedActions.includes(step.action)
    ) {
      return {
        success: false,
        message: `Step "${step.id}" requests an unknown skill or unsupported action. No steps were run.`,
        error: 'INVALID_WORKFLOW',
      };
    }
    if (
      requiresSkillActionConfirmation(skillId, step.action, skill.securityTier, false) ||
      skill.securityTier >= 3 ||
      !adapter.canRunWithoutConfirmation(skillId)
    ) {
      return {
        success: false,
        message: `Step "${step.id}" needs its own confirmation or is blocked by App Permissions. Run that action separately; no workflow steps were run.`,
        error: 'WORKFLOW_CONFIRMATION_REQUIRED',
      };
    }
  }

  const results = new Map<
    string,
    { success: boolean; message: string; status: 'success' | 'failed' | 'skipped' }
  >();
  for (const step of ordered) {
    if (context.signal?.aborted) {
      results.set(step.id, {
        success: false,
        message: 'Skipped because the workflow was cancelled.',
        status: 'skipped',
      });
      continue;
    }
    const blockedDependency = step.dependsOn.find((id) => results.get(id)?.status !== 'success');
    if (blockedDependency) {
      results.set(step.id, {
        success: false,
        message: `Skipped because dependency "${blockedDependency}" did not complete.`,
        status: 'skipped',
      });
      continue;
    }

    try {
      const result = await adapter.executeSkill(step.skillId as SkillId, step.action, step.params, {
        ...context,
        isConfirmedByUser: false,
      });
      if (context.signal?.aborted) {
        results.set(step.id, {
          success: false,
          message: 'Cancellation was requested while this step was running.',
          status: 'failed',
        });
        continue;
      }
      results.set(step.id, {
        success: result.success,
        message: result.message,
        status: result.success ? 'success' : 'failed',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The step failed unexpectedly.';
      console.warn(`[WorkflowExecutor] Step "${step.id}" failed:`, error);
      results.set(step.id, { success: false, message, status: 'failed' });
    }
  }

  const stepResults = ordered.map((step) => ({ id: step.id, ...results.get(step.id)! }));
  const allSucceeded = stepResults.every((result) => result.status === 'success');
  const summary = stepResults.map((result) => `${result.id}: ${result.message}`).join('\n');
  return {
    success: allSucceeded,
    message: `${allSucceeded ? 'Workflow completed.' : 'Workflow completed with failures; dependent steps were skipped.'}\n${summary}`,
    data: { stepResults },
    error: allSucceeded ? undefined : 'WORKFLOW_STEP_FAILED',
  };
}
