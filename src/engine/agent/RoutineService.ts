import { executeWorkflow } from '../skills/WorkflowExecutor';
import { SkillRegistry } from '../skills/SkillRegistry';
import { useRoutinesStore, type VoiceRoutine } from '../../state/useRoutinesStore';
import type { SkillActionResult, SkillId } from '../../types/skills';

export function matchRoutineByUtterance(
  utterance: string,
  routines: VoiceRoutine[] = useRoutinesStore.getState().routines
): VoiceRoutine | null {
  const normalized = utterance.toLowerCase().trim().replace(/[^\w\s]/g, '');
  if (!normalized) return null;

  for (const routine of routines) {
    if (!routine.enabled) continue;
    const trigger = routine.triggerPhrase.toLowerCase().trim().replace(/[^\w\s]/g, '');
    if (!trigger) continue;
    if (normalized === trigger || normalized.startsWith(`${trigger} `) || normalized.includes(`run ${trigger}`)) {
      return routine;
    }
  }
  return null;
}

export async function runVoiceRoutine(
  routine: VoiceRoutine,
  confirmed = false
): Promise<SkillActionResult> {
  const registry = SkillRegistry.getInstance();
  const result = await executeWorkflow(
    {
      workflow: routine.name,
      steps: routine.steps,
    },
    {
      getSkill: (id: SkillId) => registry.getSkill(id),
      executeSkill: (id, action, params, context) =>
        registry.executeSkill(id, action, params, context),
      canRunWithoutConfirmation: (id) => {
        const skill = registry.getSkill(id);
        return (skill?.securityTier ?? 3) <= 2;
      },
    },
    {
      sessionId: `routine-${routine.id}-${Date.now()}`,
      timestamp: Date.now(),
      isConfirmedByUser: confirmed,
    }
  );

  if (result.success) {
    useRoutinesStore.getState().markRoutineRun(routine.id);
  }
  return result;
}
