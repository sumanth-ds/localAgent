import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import type { NoteChecklistItem, NoteItem } from '../../types/entities';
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
    const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
    const extractedDecisions: string[] = [];
    const extractedActionItems: string[] = [];
    const discussionPoints: string[] = [];

    for (const line of lines) {
      const cleaned = line.replace(/^[•\-\d.\s]+/, '');
      if (/^decision\b|decided\b|agreed\b/i.test(cleaned)) {
        extractedDecisions.push(cleaned);
      } else if (/todo|action item|task|follow up|assign/i.test(cleaned)) {
        extractedActionItems.push(cleaned);
      } else {
        discussionPoints.push(cleaned);
      }
    }

    if (!formattedOutput) {
      if (extractedActionItems.length === 0 && discussionPoints.length > 1) {
        extractedActionItems.push(discussionPoints[discussionPoints.length - 1]);
      }

      formattedOutput = [
        `### Meeting: ${title}`,
        `\n**Summary:**`,
        discussionPoints.slice(0, 3).map((d) => `• ${d}`).join('\n') || `• Discussion covered: ${raw.slice(0, 100)}...`,
        ...(extractedDecisions.length > 0
          ? [`\n**Decisions:**`, extractedDecisions.map((d) => `• ${d}`).join('\n')]
          : []),
        `\n**Key Action Items:**`,
        extractedActionItems.map((a) => `• [ ] ${a}`).join('\n') || '• [ ] Review meeting summary with team',
      ].join('\n');
    }

    // Extract action item lines from formatted output
    const actionItemLines = formattedOutput
      .split('\n')
      .filter((line) => line.trim().startsWith('•') || line.trim().startsWith('-') || /^\d+\./.test(line.trim()));

    const checklistItems: NoteChecklistItem[] = (
      extractedActionItems.length > 0
        ? extractedActionItems
        : actionItemLines.map((l) => l.replace(/^[•\-\d.\[\]\s]+/, '').trim()).filter(Boolean)
    ).map((text, idx) => ({
      id: `mchk-${Date.now()}-${idx}`,
      text,
      isCompleted: false,
    }));

    const notesStore = useNotesStore.getState();

    // Save unified meeting note to local store
    const savedNote = notesStore.addNote(
      title,
      `## ${title}\n\n${formattedOutput}\n\n---\n*Original input:*\n${raw}`,
      ['meeting', 'minutes'],
      {
        category: 'meeting',
        checklist: checklistItems,
        meetingMeta: {
          summary: discussionPoints.slice(0, 3).join(' ') || formattedOutput,
          decisions: extractedDecisions,
          actionItems: checklistItems.map((c) => c.text),
          originalTranscript: raw,
        },
      }
    );

    // Extract action items into unified task notes if requested
    const createdTasks: NoteItem[] = [];
    if (params.autoCreateTasks || action === 'extract_tasks') {
      for (const item of actionItemLines.slice(0, 3)) {
        const cleanTitle = item.replace(/^[•\-\d.\[\]\s]+/, '').trim();
        if (cleanTitle.length > 3) {
          const t = notesStore.addNote(cleanTitle, `From: ${title}`, ['task', 'meeting'], {
            category: 'task',
            priority: 'high',
            dueDate: 'This week',
          });
          createdTasks.push(t);
        }
      }
    }

    return {
      success: true,
      message: `${formattedOutput}${createdTasks.length > 0 ? `\n\n📋 *Created ${createdTasks.length} task(s) in Notes.*` : ''}`,
      data: { formattedOutput, tasks: createdTasks, title, note: savedNote },
    };
  }
}
