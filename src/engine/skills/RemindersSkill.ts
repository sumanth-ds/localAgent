import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { useRemindersStore } from '../../state/useRemindersStore';
import { cancelReminderNotification, parseReminderTimestamp, scheduleReminderNotification } from './ReminderScheduler';
import { z } from 'zod';
import { Logger } from '../diagnostics/Logger';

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
        const title = params.title?.trim();
        if (!title) return { success: false, message: 'What should I remind you about?', error: 'MISSING_TITLE' };
        const dueTime = params.dueTime || 'in 1 hour';
        const timestamp = params.timestamp || parseReminderTimestamp(dueTime);
        if (timestamp <= Date.now()) return { success: false, message: 'That reminder time has passed. Please choose a future time.' };
        const reminder = store.addReminder(title, dueTime, timestamp);
        try {
          const notificationId = await scheduleReminderNotification(title, timestamp, reminder.id);
          store.setNotificationId(reminder.id, notificationId);
        } catch (error: unknown) {
          store.cancelReminder(reminder.id);
          return { success: false, message: error instanceof Error ? error.message : 'Could not schedule this reminder.', error: 'SCHEDULE_FAILED' };
        }

        return {
          success: true,
          message: `Reminder set for ${new Date(timestamp).toLocaleString()}: ${title}.`,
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
        const updated = store.reminders.find((item) => item.id === params.id);
        if (ok && updated) {
          try {
            await cancelReminderNotification(updated.notificationId);
            const notificationId = await scheduleReminderNotification(updated.title, updated.timestamp, updated.id);
            store.setNotificationId(updated.id, notificationId);
          } catch (error: unknown) {
            return { success: false, message: error instanceof Error ? error.message : 'Could not reschedule reminder.' };
          }
        }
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
        const reminder = store.reminders.find((item) => item.id === params.id);
        if (reminder) {
          await cancelReminderNotification(reminder.notificationId).catch((err: unknown) => {
            Logger.debug('RemindersSkill', 'cancelReminderNotification failed', {
              error: err instanceof Error ? err.message : String(err),
            });
          });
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
