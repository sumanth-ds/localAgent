import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { useRemindersStore } from '../../state/useRemindersStore';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { z } from 'zod';

const RemindersParamsSchema = z.object({
  title: z.coerce.string().optional(),
  dueTime: z.coerce.string().optional(),
  timestamp: z.coerce.number().optional(),
  id: z.coerce.string().optional(),
  minutes: z.coerce.number().optional(),
});

export class RemindersSkill extends BaseSkill<z.infer<typeof RemindersParamsSchema>> {
  id = 'reminders' as const;
  name = 'Reminders';
  description = 'Create, schedule, snooze, and cancel time-sensitive reminders with local notification support.';
  category = 'organization' as const;
  supportedActions = ['create', 'list', 'snooze', 'cancel'];
  requiredPermissions = ['android.permission.POST_NOTIFICATIONS'];
  securityTier = 2 as const;
  schema = RemindersParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof RemindersParamsSchema>): Promise<SkillActionResult> {
    const store = useRemindersStore.getState();

    switch (action) {
      case 'create': {
        const title = params.title || 'Reminder';
        const dueTime = params.dueTime || 'in 1 hour';
        const reminder = store.addReminder(title, dueTime, params.timestamp);

        // Attempt native alarm/reminder scheduling if time is present
        if (ExpoAgentTools && params.dueTime) {
          try {
            const timeMatch = params.dueTime.match(/(\d{1,2}):?(\d{2})?\s*(am|pm)?/i);
            if (timeMatch) {
              let hour = parseInt(timeMatch[1], 10);
              const mins = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
              if (timeMatch[3]?.toLowerCase() === 'pm' && hour < 12) hour += 12;
              if (timeMatch[3]?.toLowerCase() === 'am' && hour === 12) hour = 0;
              await ExpoAgentTools.executeTool('set_alarm', JSON.stringify({ hour, minutes: mins, label: title }));
            }
          } catch (_) {}
        }

        return {
          success: true,
          message: `Scheduled reminder: "${title}" for ${dueTime}.`,
          data: reminder,
        };
      }
      case 'list': {
        const all = store.reminders;
        return {
          success: true,
          message: all.length > 0 ? `You have ${all.length} active reminder(s).` : 'No upcoming reminders.',
          data: all,
        };
      }
      case 'snooze': {
        if (!params.id) {
          const first = store.reminders[0];
          if (first) params.id = first.id;
          else return { success: false, message: 'No reminders to snooze.' };
        }
        const ok = store.snoozeReminder(params.id, params.minutes || 10);
        return {
          success: ok,
          message: ok ? `Reminder snoozed for ${params.minutes || 10} minutes.` : 'Reminder not found.',
        };
      }
      case 'cancel': {
        if (!params.id) {
          const first = store.reminders[0];
          if (first) params.id = first.id;
          else return { success: false, message: 'No reminders to cancel.' };
        }
        const ok = store.cancelReminder(params.id);
        return {
          success: ok,
          message: ok ? 'Reminder cancelled.' : 'Reminder not found.',
        };
      }
      default:
        throw new Error(`Unsupported reminders action: ${action}`);
    }
  }
}
