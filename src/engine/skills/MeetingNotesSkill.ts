import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { useTasksStore } from '../../state/useTasksStore';
import { useNotesStore } from '../../state/useNotesStore';
import { RuntimeFactory } from '../ai/RuntimeFactory';
import { z } from 'zod';
import { ContentRefinementEngine } from '../content/ContentRefinementEngine';

const MeetingNotesParamsSchema = z.object({
  transcript: z.coerce.string(),
  title: z.coerce.string().default('Meeting Notes'),
  autoCreateTasks: z.coerce.boolean().default(false),
});

export class MeetingNotesSkill extends BaseSkill<z.infer<typeof MeetingNotesParamsSchema>> {
  id = 'meeting_notes' as const;
  name = 'Meeting Notes';
  description = 'Converts raw transcripts or discussion notes into structured meeting minutes, key decisions, and prioritized tasks.';
  category = 'productivity' as const;
  supportedActions = ['structure', 'extract_tasks'];
  requiredPermissions = [];
  securityTier = 2 as const;
  schema = MeetingNotesParamsSchema;

  protected async handleAction(
    action: string,
    params: z.infer<typeof MeetingNotesParamsSchema>,
    context?: import('../../types/tools').ToolContext,
  ): Promise<SkillActionResult> {
    const raw = (params.transcript || '').trim();
    if (!raw) {
      return {
        success: false,
        message: 'Please provide a meeting transcript or notes to structure.',
        suggestedFollowUp: 'What discussion or transcript would you like me to analyze?',
      };
    }

    const result = await ContentRefinementEngine.getInstance().refine({
      skillId: this.id,
      action,
      operation: 'SUMMARIZE',
      content: raw,
      instruction: `Structure these meeting notes titled "${params.title}" as a concise summary, decisions, and action items. Do not invent owners, decisions, or tasks.`,
      userRequested: context?.contentRefinementAllowed ?? true,
    }, RuntimeFactory.getRuntime(), context?.signal);
    if (!result.decision.required) {
      return {
        success: false,
        message: 'No meeting-note transformation was explicitly requested; the transcript was not changed or saved.',
        error: 'REFINEMENT_NOT_REQUESTED',
        data: result.transformation,
      };
    }
    if (result.status === 'fallback') {
      return {
        success: false,
        message: `I couldn't safely structure these meeting notes, so I did not save or create tasks. The original transcript is unchanged. ${result.error || ''}`.trim(),
        error: 'REFINEMENT_FALLBACK',
        data: result.transformation,
      };
    }

    const formattedOutput = result.transformation.transformed;
    useNotesStore.getState().addNote(
      params.title,
      `## Structured meeting notes\n${formattedOutput}\n\n## Original transcript\n${raw}`,
      ['meeting', 'minutes'],
    );

    // Extract action items into real tasks if requested or by default
    const actionItemLines = formattedOutput
      .split('\n')
      .filter((line) => line.trim().startsWith('•') || line.trim().startsWith('-') || /^\d+\./.test(line.trim()));

    const createdTasks = [];
    if (params.autoCreateTasks) {
      const tasksStore = useTasksStore.getState();
      for (const item of actionItemLines.slice(0, 3)) {
        const cleanTitle = item.replace(/^[•\-\d.\s]+/, '').trim();
        if (cleanTitle.length > 5) {
          const t = tasksStore.addTask(cleanTitle, 'high', 'This week', `Generated from: ${params.title}`);
          createdTasks.push(t);
        }
      }
    }

    return {
      success: true,
      message: `${formattedOutput}\n\n${createdTasks.length > 0 ? `📋 *Created ${createdTasks.length} task(s) from action items.*` : ''}`,
      data: { ...result.transformation, tasks: createdTasks },
    };
  }
}
