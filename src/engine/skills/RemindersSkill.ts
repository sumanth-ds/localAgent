import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { useRemindersStore } from '../../state/useRemindersStore';
import {
  cancelReminderNotifications,
  parseReminderTimestamp,
  scheduleReminderNotifications,
} from './ReminderScheduler';
import { formatScheduleLabel, parseLeadTimeMinutes } from './CalendarTime';
import type { RecurrenceRule, ReminderPriority } from '../../types/calendar';
import { z } from 'zod';
import { Logger } from '../diagnostics/Logger';

const RecurrenceSchema = z.enum(['none', 'daily', 'weekdays', 'weekly', 'monthly']).optional();
const PrioritySchema = z.enum(['low', 'normal', 'high']).optional();

const RemindersParamsSchema = z.object({
  title: z.coerce.string().optional(),
  dueTime: z.coerce.string().optional(),
  timestamp: z.coerce.number().optional(),
  id: z.coerce.string().optional(),
  minutes: z.coerce.number().optional(),
  recurrence: RecurrenceSchema,
  leadTimeMinutes: z.coerce.number().optional(),
  priority: PrioritySchema,
  notes: z.coerce.string().optional(),
  includeCompleted: z.coerce.boolean().optional(),
});

function extractRecurrenceFromText(text: string): RecurrenceRule {
  const lower = text.toLowerCase();
  if (/\bevery\s+(?:day|morning|evening|night)\b|\bdaily\b/.test(lower)) return 'daily';
  if (/\bevery\s+weekday\b|\bweekdays\b/.test(lower)) return 'weekdays';
  if (/\bevery\s+week\b|\bweekly\b/.test(lower)) return 'weekly';
  if (/\bevery\s+month\b|\bmonthly\b/.test(lower)) return 'monthly';
  return 'none';
}

export class RemindersSkill extends BaseSkill<z.infer<typeof RemindersParamsSchema>> {
  id = 'reminders' as const;
  name = 'Reminders';
  description = 'Create, schedule, snooze, complete, and cancel recurring reminders with advance lead-time alerts.';
  category = 'organization' as const;
  supportedActions = ['create', 'list', 'snooze', 'complete', 'cancel'];
  requiredPermissions = ['android.permission.POST_NOTIFICATIONS'];
  securityTier = 2 as const;
  schema = RemindersParamsSchema;

  parseIntent(utterance: string): { skill: 'reminders'; action: string; params: Record<string, unknown> } | null {
    const lower = utterance.toLowerCase().trim();

    if (/^(?:please\s+)?(?:list|show|what(?:'s| are)|view)\s+(?:my\s+)?reminders?\b/i.test(lower)) {
      return { skill: 'reminders', action: 'list', params: {} };
    }

    if (/^(?:please\s+)?snooze\s+(?:my\s+|the\s+)?reminder\b/i.test(lower)) {
      const minsMatch = lower.match(/\b(?:by|for)\s+(\d+)\s*(?:min|mins|minutes?)\b/);
      return {
        skill: 'reminders',
        action: 'snooze',
        params: { minutes: minsMatch ? Number(minsMatch[1]) : 10 },
      };
    }

    if (/^(?:please\s+)?(?:complete|finish|mark\s+done)\s+(?:the\s+)?reminder\b/i.test(lower)) {
      return { skill: 'reminders', action: 'complete', params: {} };
    }

    if (/^(?:please\s+)?(?:cancel|delete|remove)\s+(?:the\s+|my\s+)?reminder\b/i.test(lower)) {
      return { skill: 'reminders', action: 'cancel', params: {} };
    }

    if (/^(?:please\s+)?(?:remind me|set (?:a )?reminder|create (?:a )?reminder)\b/i.test(lower)) {
      const content = utterance
        .replace(/^(?:please\s+)?(?:remind me(?:\s+to)?|set (?:a )?reminder(?:\s+to)?|create (?:a )?reminder(?:\s+to)?)\s*/i, '')
        .trim();
      const leadTimeMinutes = parseLeadTimeMinutes(content);
      const recurrence = extractRecurrenceFromText(content);
      const when = content.match(
        /\b(?:in\s+\d+\s+(?:minutes?|mins?|hours?|hrs?|days?)|(?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?|tomorrow(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?|today(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?|tonight|this\s+(?:morning|afternoon|evening)|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?|on\s+\w+(?:\s+\d{1,2})?(?:\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?)\b/i
      );
      const dueTime = when?.[0] || 'in 1 hour';
      const title = when
        ? content
            .slice(0, when.index)
            .replace(/\b(?:every\s+(?:day|weekday|week|month)|daily|weekly|monthly|weekdays)\b/gi, '')
            .replace(/[,:;\s]+$/, '')
            .trim()
        : content.replace(/^(?:to\s+)?/, '').trim();

      return {
        skill: 'reminders',
        action: 'create',
        params: {
          title: title || content,
          dueTime,
          recurrence,
          leadTimeMinutes,
        },
      };
    }

    return null;
  }

  protected async handleAction(action: string, params: z.infer<typeof RemindersParamsSchema>): Promise<SkillActionResult> {
    const store = useRemindersStore.getState();

    switch (action) {
      case 'create': {
        const title = params.title?.trim();
        if (!title) return { success: false, message: 'What should I remind you about?', error: 'MISSING_TITLE' };

        const dueTime = params.dueTime || 'in 1 hour';
        const timestamp = params.timestamp || parseReminderTimestamp(dueTime);
        if (timestamp <= Date.now()) {
          return { success: false, message: 'That reminder time has passed. Please choose a future time.' };
        }

        const recurrence: RecurrenceRule = params.recurrence ?? extractRecurrenceFromText(dueTime);
        const leadTimeMinutes = params.leadTimeMinutes ?? parseLeadTimeMinutes(dueTime);
        const priority: ReminderPriority = params.priority ?? 'normal';

        const reminder = store.addReminder(title, dueTime, timestamp, {
          recurrence,
          leadTimeMinutes,
          priority,
          notes: params.notes,
        });

        let notificationScheduled = false;
        try {
          const { notificationId, advanceNotificationId } = await scheduleReminderNotifications(
            title,
            timestamp,
            reminder.id,
            leadTimeMinutes,
            'reminder'
          );
          store.setNotificationIds(reminder.id, notificationId, advanceNotificationId);
          notificationScheduled = true;
        } catch (error: unknown) {
          Logger.debug('RemindersSkill', 'Notification scheduling skipped/failed', {
            error: error instanceof Error ? error.message : String(error),
          });
        }

        const advanceNote = leadTimeMinutes > 0 ? ` (with ${leadTimeMinutes}m advance alert)` : '';
        const recurNote = recurrence !== 'none' ? ` [${recurrence}]` : '';
        const osNote = notificationScheduled ? '' : ' (saved locally; OS notification unavailable)';
        return {
          success: true,
          message: `Reminder set for ${formatScheduleLabel(timestamp)}${advanceNote}${recurNote}: ${title}.${osNote}`,
          data: useRemindersStore.getState().reminders.find((r) => r.id === reminder.id) || reminder,
        };
      }

      case 'list': {
        const all = params.includeCompleted
          ? store.reminders
          : store.reminders.filter((r) => !r.isCompleted);
        const sorted = [...all].sort((a, b) => a.timestamp - b.timestamp);
        return {
          success: true,
          message:
            sorted.length > 0
              ? `You have ${sorted.length} active reminder(s): ${sorted
                  .slice(0, 3)
                  .map((r) => `${r.title} (${formatScheduleLabel(r.timestamp)})`)
                  .join('; ')}.`
              : 'No upcoming reminders.',
          data: sorted,
        };
      }

      case 'snooze': {
        const targetId = params.id || store.reminders.find((r) => !r.isCompleted)?.id;
        if (!targetId) {
          return { success: false, message: 'No reminders to snooze.' };
        }
        const existing = store.reminders.find((item) => item.id === targetId);
        if (existing) {
          await cancelReminderNotifications(existing.notificationId, existing.advanceNotificationId).catch(
            (err: unknown) => {
              Logger.debug('RemindersSkill', 'cancelReminderNotifications failed during snooze', {
                error: err instanceof Error ? err.message : String(err),
              });
            }
          );
        }
        const minutes = params.minutes || 10;
        const ok = store.snoozeReminder(targetId, minutes);
        const updated = useRemindersStore.getState().reminders.find((item) => item.id === targetId);
        if (ok && updated) {
          try {
            const { notificationId, advanceNotificationId } = await scheduleReminderNotifications(
              updated.title,
              updated.timestamp,
              updated.id,
              updated.leadTimeMinutes ?? 0,
              'reminder'
            );
            store.setNotificationIds(updated.id, notificationId, advanceNotificationId);
          } catch (error: unknown) {
            return {
              success: false,
              message: error instanceof Error ? error.message : 'Could not reschedule reminder.',
            };
          }
        }
        return {
          success: ok,
          message: ok ? `Reminder snoozed for ${minutes} minutes.` : 'Reminder not found.',
          data: updated,
        };
      }

      case 'complete': {
        const targetId = params.id || store.reminders.find((r) => !r.isCompleted)?.id;
        if (!targetId) {
          return { success: false, message: 'No active reminders to complete.' };
        }
        const existing = store.reminders.find((item) => item.id === targetId);
        if (existing) {
          await cancelReminderNotifications(existing.notificationId, existing.advanceNotificationId).catch(
            (err: unknown) => {
              Logger.debug('RemindersSkill', 'cancelReminderNotifications failed during complete', {
                error: err instanceof Error ? err.message : String(err),
              });
            }
          );
        }
        const { completed, nextOccurrence } = store.completeReminder(targetId);
        if (!completed) {
          return { success: false, message: 'Reminder not found.' };
        }
        if (nextOccurrence) {
          try {
            const { notificationId, advanceNotificationId } = await scheduleReminderNotifications(
              nextOccurrence.title,
              nextOccurrence.timestamp,
              nextOccurrence.id,
              nextOccurrence.leadTimeMinutes ?? 0,
              'reminder'
            );
            store.setNotificationIds(nextOccurrence.id, notificationId, advanceNotificationId);
          } catch (err: unknown) {
            Logger.debug('RemindersSkill', 'Failed to schedule next recurring reminder', {
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }
        return {
          success: true,
          message: nextOccurrence
            ? `Completed "${completed.title}". Next occurrence scheduled for ${formatScheduleLabel(nextOccurrence.timestamp)}.`
            : `Completed "${completed.title}".`,
          data: { completed, nextOccurrence },
        };
      }

      case 'cancel': {
        const targetId = params.id || store.reminders[0]?.id;
        if (!targetId) {
          return { success: false, message: 'No reminders to cancel.' };
        }
        const reminder = store.reminders.find((item) => item.id === targetId);
        if (reminder) {
          await cancelReminderNotifications(reminder.notificationId, reminder.advanceNotificationId).catch(
            (err: unknown) => {
              Logger.debug('RemindersSkill', 'cancelReminderNotifications failed', {
                error: err instanceof Error ? err.message : String(err),
              });
            }
          );
        }
        const ok = store.cancelReminder(targetId);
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
