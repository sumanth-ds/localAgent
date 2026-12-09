import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { z } from 'zod';
import { formatScheduleLabel, parseCalendarTime, parseLeadTimeMinutes } from './CalendarTime';
import { cancelReminderNotifications, scheduleReminderNotifications } from './ReminderScheduler';
import { useCalendarStore } from '../../state/useCalendarStore';
import type { RecurrenceRule } from '../../types/calendar';
import { Linking } from 'react-native';
import { Logger } from '../diagnostics/Logger';

const RecurrenceSchema = z.enum(['none', 'daily', 'weekdays', 'weekly', 'monthly']).optional();

const CalendarParamsSchema = z.object({
  title: z.coerce.string().optional(),
  time: z.coerce.string().optional(),
  startDate: z.coerce.string().optional(),
  date: z.coerce.string().optional(),
  dateTime: z.coerce.string().optional(),
  durationMinutes: z.coerce.number().optional(),
  location: z.coerce.string().optional(),
  description: z.coerce.string().optional(),
  recurrence: RecurrenceSchema,
  leadTimeMinutes: z.coerce.number().optional(),
  eventId: z.coerce.string().optional(),
  range: z.enum(['today', 'week', 'upcoming', 'all']).optional(),
  reason: z.coerce.string().optional(),
  openNativeCalendar: z.coerce.boolean().optional(),
});

export class CalendarSkill extends BaseSkill<z.infer<typeof CalendarParamsSchema>> {
  id = 'calendar' as const;
  name = 'Calendar';
  description = 'Create, list, update, and cancel local calendar events with advance alerts and recurrence.';
  category = 'organization' as const;
  supportedActions = ['create', 'list', 'update', 'cancel'];
  requiredPermissions = [];
  securityTier = 2 as const;
  schema = CalendarParamsSchema;

  parseIntent(utterance: string): { skill: 'calendar'; action: string; params: Record<string, unknown> } | null {
    const lower = utterance.toLowerCase().trim();

    if (
      /\b(what(?:'s| is) on|show|list|check|view)\b/.test(lower) &&
      /\b(calendar|schedule|agenda|events?|meetings?)\b/.test(lower)
    ) {
      const range = lower.includes('today')
        ? 'today'
        : lower.includes('week')
          ? 'week'
          : 'upcoming';
      return { skill: 'calendar', action: 'list', params: { range } };
    }

    if (
      /\b(cancel|delete|remove)\b/.test(lower) &&
      /\b(calendar|event|meeting|appointment)\b/.test(lower)
    ) {
      const titleMatch = utterance.match(
        /(?:cancel|delete|remove)\s+(?:the\s+|my\s+)?(?:calendar\s+event\s+|event\s+|meeting\s+|appointment\s+)?(?:called\s+|named\s+)?(.+)/i
      );
      return {
        skill: 'calendar',
        action: 'cancel',
        params: { title: titleMatch?.[1]?.trim() || '' },
      };
    }

    if (lower.includes('calendar') || lower.includes('schedule a') || lower.includes('book a meeting')) {
      const match = utterance.match(/schedule\s*(?:a\s*)?(.*?)\s*(?:for|at|on)\s*(.*)/i);
      const title = match ? match[1].trim() : 'Meeting';
      const time = match ? match[2].trim() : 'tomorrow at 10am';
      const leadTimeMinutes = parseLeadTimeMinutes(utterance);
      return {
        skill: 'calendar',
        action: 'create',
        params: { title, time, leadTimeMinutes: leadTimeMinutes || 15 },
      };
    }

    return null;
  }

  protected async handleAction(action: string, params: z.infer<typeof CalendarParamsSchema>): Promise<SkillActionResult> {
    const store = useCalendarStore.getState();

    switch (action) {
      case 'create': {
        const title = params.title?.trim() || 'Meeting';
        const rawTime = (params.time || params.startDate || params.date || params.dateTime || 'tomorrow at 10am').trim();
        const beginTime = parseCalendarTime(rawTime) || Date.now() + 24 * 60 * 60 * 1000;
        const durationMs = Math.max(15, params.durationMinutes ?? 60) * 60_000;
        const endTime = beginTime + durationMs;
        const recurrence: RecurrenceRule = params.recurrence ?? 'none';
        const leadTimeMinutes = params.leadTimeMinutes ?? 15;

        const event = store.addEvent({
          title,
          startTime: beginTime,
          endTime,
          location: params.location,
          description: params.description,
          recurrence,
          leadTimeMinutes,
        });

        try {
          const { notificationId, advanceNotificationId } = await scheduleReminderNotifications(
            title,
            beginTime,
            event.id,
            leadTimeMinutes,
            'calendar'
          );
          store.setNotificationIds(event.id, notificationId, advanceNotificationId);
        } catch (err: unknown) {
          Logger.debug('CalendarSkill', 'Notification scheduling skipped/failed for calendar event', {
            error: err instanceof Error ? err.message : String(err),
          });
        }

        if (params.openNativeCalendar !== false && ExpoAgentTools) {
          try {
            const res = await ExpoAgentTools.executeTool(
              'create_calendar_event',
              JSON.stringify({
                title,
                beginTime,
                endTime,
                location: params.location || '',
                description: params.description || '',
              })
            );
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            if (parsed?.status === 'success') {
              return {
                success: true,
                message: `Scheduled "${title}" for ${formatScheduleLabel(beginTime)} (${leadTimeMinutes}m advance alert) and opened calendar form.`,
                data: {
                  id: event.id,
                  title,
                  beginTime,
                  endTime,
                  location: event.location,
                  recurrence,
                  leadTimeMinutes,
                  status: 'prepared',
                },
              };
            }
          } catch (error) {
            Logger.debug('CalendarSkill', 'Native calendar event creation notice', {
              error: error instanceof Error ? error.message : String(error),
            });
          }
        }

        if (params.openNativeCalendar !== false) {
          try {
            await Linking.openURL(`content://com.android.calendar/time/${beginTime}`);
          } catch (e) {
            Logger.debug('CalendarSkill', 'Linking.openURL calendar intent failed', {
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }

        return {
          success: true,
          message: `Calendar event prepared for "${title}" on ${formatScheduleLabel(beginTime)}.`,
          data: {
            id: event.id,
            title,
            time: rawTime,
            beginTime,
            endTime,
            location: event.location,
            recurrence,
            leadTimeMinutes,
            status: 'prepared',
          },
        };
      }

      case 'list': {
        const now = Date.now();
        const startOfToday = new Date(now);
        startOfToday.setHours(0, 0, 0, 0);
        const range = params.range ?? 'upcoming';

        let startMs = startOfToday.getTime();
        let endMs = now + 30 * 86_400_000;
        if (range === 'today') {
          endMs = startMs + 86_400_000 - 1;
        } else if (range === 'week') {
          endMs = startMs + 7 * 86_400_000 - 1;
        } else if (range === 'all') {
          startMs = 0;
          endMs = now + 365 * 86_400_000;
        }

        const events = store.getEventsForRange(startMs, endMs);
        return {
          success: true,
          message:
            events.length > 0
              ? `You have ${events.length} event(s) (${range}): ${events
                  .slice(0, 3)
                  .map((e) => `${e.title} (${formatScheduleLabel(e.startTime, now)})`)
                  .join('; ')}.`
              : `No calendar events found for ${range}.`,
          data: events,
        };
      }

      case 'update': {
        const targetId =
          params.eventId ||
          store.events.find((e) =>
            params.title ? e.title.toLowerCase().includes(params.title.toLowerCase()) : false
          )?.id;
        if (!targetId) {
          return { success: false, message: 'Calendar event not found.', error: 'NOT_FOUND' };
        }
        const existing = store.events.find((e) => e.id === targetId);
        if (!existing) {
          return { success: false, message: 'Calendar event not found.', error: 'NOT_FOUND' };
        }

        const rawTime = params.time || params.startDate || params.date || params.dateTime;
        const newStart = rawTime ? parseCalendarTime(rawTime) : existing.startTime;
        if (newStart === null) {
          return { success: false, message: `Could not parse time "${rawTime}".`, error: 'INVALID_ARGUMENT' };
        }
        const duration = params.durationMinutes
          ? Math.max(15, params.durationMinutes) * 60_000
          : existing.endTime - existing.startTime;

        const updated = store.updateEvent(targetId, {
          title: params.title?.trim() || existing.title,
          startTime: newStart,
          endTime: newStart + duration,
          location: params.location ?? existing.location,
          description: params.description ?? existing.description,
          recurrence: params.recurrence ?? existing.recurrence,
          leadTimeMinutes: params.leadTimeMinutes ?? existing.leadTimeMinutes,
        });

        if (updated) {
          await cancelReminderNotifications(existing.notificationId, existing.advanceNotificationId).catch(() => undefined);
          try {
            const { notificationId, advanceNotificationId } = await scheduleReminderNotifications(
              updated.title,
              updated.startTime,
              updated.id,
              updated.leadTimeMinutes,
              'calendar'
            );
            store.setNotificationIds(updated.id, notificationId, advanceNotificationId);
          } catch (err: unknown) {
            Logger.debug('CalendarSkill', 'Failed to reschedule updated calendar event notifications', {
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }

        return {
          success: true,
          message: `Updated "${updated?.title}" for ${formatScheduleLabel(newStart)}.`,
          data: updated,
        };
      }

      case 'cancel': {
        const target =
          (params.eventId && store.events.find((e) => e.id === params.eventId)) ||
          (params.title
            ? store.events.find((e) => e.title.toLowerCase().includes(params.title!.toLowerCase()))
            : store.events[0]);

        if (!target) {
          return { success: false, message: 'No matching calendar event found to cancel.', error: 'NOT_FOUND' };
        }

        await cancelReminderNotifications(target.notificationId, target.advanceNotificationId).catch(() => undefined);
        store.deleteEvent(target.id);
        return {
          success: true,
          message: `Cancelled calendar event "${target.title}".`,
          data: target,
        };
      }

      default:
        return {
          success: false,
          message: `Unsupported calendar action: ${action}`,
          error: 'UNSUPPORTED_ACTION',
        };
    }
  }
}
