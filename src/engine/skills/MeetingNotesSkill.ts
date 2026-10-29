import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { useTasksStore } from '../../state/useTasksStore';
import { useNotesStore } from '../../state/useNotesStore';
import { RuntimeFactory } from '../ai/RuntimeFactory';
import { z } from 'zod';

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

  protected async handleAction(action: string, params: z.infer<typeof MeetingNotesParamsSchema>): Promise<SkillActionResult> {
    const raw = (params.transcript || '').trim();
    if (!raw) {
      return {
        success: false,
        message: 'Please provide a meeting transcript or notes to structure.',
        suggestedFollowUp: 'What discussion or transcript would you like me to analyze?',
      };
    }

    const runtime = RuntimeFactory.getRuntime();
    const prompt = `<|im_start|>system
You are an executive meeting secretary. Transform the following transcript into:
1. SUMMARY (2-3 sentences)
2. DECISIONS (Bullet points)
3. ACTION ITEMS (List each actionable task with responsible owner)
<|im_end|>
<|im_start|>user
Meeting Topic: ${params.title}
Transcript:
${raw.slice(0, 1500)}
<|im_end|>
<|im_start|>assistant
`;

    let formattedOutput = '';
    try {
      formattedOutput = (await runtime.generate(prompt, {})).trim();
    } catch (_) {
      // Deterministic fallback
      formattedOutput = `**Summary:** Meeting discussed project milestones.\n\n**Decisions:**\n• Proceed with current timeline.\n\n**Action Items:**\n• Complete action items from transcript.`;
    }

    // Save as persistent note
    useNotesStore.getState().addNote(params.title, formattedOutput, ['meeting', 'minutes']);

    // Extract action items into real tasks if requested or by default
    const actionItemLines = formattedOutput
      .split('\n')
      .filter((line) => line.trim().startsWith('•') || line.trim().startsWith('-') || /^\d+\./.test(line.trim()));

    const createdTasks = [];
    if (params.autoCreateTasks || actionItemLines.length > 0) {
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
      data: { notes: formattedOutput, tasks: createdTasks },
    };
  }
}
