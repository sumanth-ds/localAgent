import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { useTasksStore } from '../../state/useTasksStore';
import { useNotesStore } from '../../state/useNotesStore';
import { RuntimeFactory } from '../ai/RuntimeFactory';
import { z } from 'zod';
import { ContentRefinementEngine } from '../content/ContentRefinementEngine';
import { Logger } from '../diagnostics/Logger';

const MeetingNotesParamsSchema = z.object({
  transcript: z.coerce.string().optional(),
  notes: z.coerce.string().optional(),
  text: z.coerce.string().optional(),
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
    const raw = (params.transcript || params.notes || params.text || '').trim();
    if (!raw) {
      return {
        success: false,
        message: 'Please provide a meeting transcript or notes to structure.',
        suggestedFollowUp: 'What discussion or transcript would you like me to analyze?',
      };
    }

    const title = params.title || 'Meeting Notes';
    let formattedOutput = '';

    // Attempt AI refinement if available
    try {
      const result = await ContentRefinementEngine.getInstance().refine(
        {
          skillId: this.id,
          action,
          operation: 'SUMMARIZE',
          content: raw,
          instruction: `Structure these meeting notes titled "${title}" into Summary, Decisions, and Action Items.`,
          userRequested: context?.contentRefinementAllowed ?? true,
        },
        RuntimeFactory.getRuntime(),
        context?.signal
      );

      if (result.status === 'transformed' && result.transformation?.transformed) {
        formattedOutput = result.transformation.transformed;
      }
    } catch (e) {
      Logger.debug('MeetingNotesSkill', 'LLM refinement threw; falling back to deterministic local structuring', {
        error: e instanceof Error ? e.message : String(e),
      });
      // Fall through to deterministic local structuring
    }

    // High quality deterministic local structuring fallback
    if (!formattedOutput) {
      const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
      const actionItems: string[] = [];
      const discussionPoints: string[] = [];

      for (const line of lines) {
        if (/todo|action item|task|follow up|assign/i.test(line)) {
          actionItems.push(line.replace(/^[•\-\d.\s]+/, ''));
        } else {
          discussionPoints.push(line.replace(/^[•\-\d.\s]+/, ''));
        }
      }

      if (actionItems.length === 0 && discussionPoints.length > 1) {
        actionItems.push(discussionPoints[discussionPoints.length - 1]);
      }

      formattedOutput = [
        `### Meeting: ${title}`,
        `\n**Summary:**`,
        discussionPoints.slice(0, 3).map((d) => `• ${d}`).join('\n') || `• Discussion covered: ${raw.slice(0, 100)}...`,
        `\n**Key Action Items:**`,
        actionItems.map((a) => `• [ ] ${a}`).join('\n') || '• [ ] Review meeting summary with team',
      ].join('\n');
    }

    // Save note to local store
    useNotesStore.getState().addNote(
      title,
      `## ${title}\n\n${formattedOutput}\n\n---\n*Original input:*\n${raw}`,
      ['meeting', 'minutes']
    );

    // Extract action items into real tasks if requested or by default
    const actionItemLines = formattedOutput
      .split('\n')
      .filter((line) => line.trim().startsWith('•') || line.trim().startsWith('-') || /^\d+\./.test(line.trim()));

    const createdTasks = [];
    if (params.autoCreateTasks || action === 'extract_tasks') {
      const tasksStore = useTasksStore.getState();
      for (const item of actionItemLines.slice(0, 3)) {
        const cleanTitle = item.replace(/^[•\-\d.\[\]\s]+/, '').trim();
        if (cleanTitle.length > 3) {
          const t = tasksStore.addTask(cleanTitle, 'high', 'This week', `From: ${title}`);
          createdTasks.push(t);
        }
      }
    }

    return {
      success: true,
      message: `${formattedOutput}${createdTasks.length > 0 ? `\n\n📋 *Created ${createdTasks.length} task(s) in Tasks.*` : ''}`,
      data: { formattedOutput, tasks: createdTasks, title },
    };
  }
}
