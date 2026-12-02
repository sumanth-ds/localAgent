import { z } from 'zod';
import type { AgentTool } from '../../types/tools';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { formatScheduleLabel, parseCalendarTime } from '../skills/CalendarTime';
import { scheduleReminderNotifications } from '../skills/ReminderScheduler';
import { useCalendarStore } from '../../state/useCalendarStore';
import { Logger } from '../diagnostics/Logger';

const CalendarSchema = z.object({
  title: z.coerce.string(),
  time: z.coerce.string(),
  durationMinutes: z.coerce.number().optional(),
  location: z.coerce.string().optional(),
  description: z.coerce.string().optional(),
  recurrence: z.enum(['none', 'daily', 'weekdays', 'weekly', 'monthly']).optional(),
  leadTimeMinutes: z.coerce.number().optional(),
});

export const CalendarTool: AgentTool<z.infer<typeof CalendarSchema>> = {
  name: 'create_calendar_event',
  description: 'Creates an event in the local calendar with optional advance alert and recurrence.',
  securityTier: 2,
  schema: CalendarSchema,
  async execute(params) {
    const beginTime = parseCalendarTime(params.time);
    if (beginTime === null) {
      return {
        status: 'failed',
        code: 'INVALID_ARGUMENT',
        message: `I couldn't determine the date and time for "${params.time}". No calendar event was opened.`,
      };
    }

    const durationMs = Math.max(15, params.durationMinutes ?? 60) * 60_000;
    const endTime = beginTime + durationMs;
    const leadTimeMinutes = params.leadTimeMinutes ?? 15;
    const store = useCalendarStore.getState();

    const event = store.addEvent({
      title: params.title,
      startTime: beginTime,
      endTime,
      location: params.location,
      description: params.description,
      recurrence: params.recurrence ?? 'none',
      leadTimeMinutes,
    });

    try {
      const { notificationId, advanceNotificationId } = await scheduleReminderNotifications(
        params.title,
        beginTime,
        event.id,
        leadTimeMinutes,
        'calendar'
      );
      store.setNotificationIds(event.id, notificationId, advanceNotificationId);
    } catch (err: unknown) {
      Logger.debug('CalendarTool', 'Notification scheduling skipped/failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }

    if (!ExpoAgentTools) {
      return {
        status: 'success',
        id: event.id,
        title: params.title,
        beginTime,
        endTime,
        message: `Saved "${params.title}" to your local calendar for ${formatScheduleLabel(beginTime)}.`,
      };
    }

    try {
      const res = await ExpoAgentTools.executeTool(
        'create_calendar_event',
        JSON.stringify({
          ...params,
          beginTime,
          endTime,
        })
      );
      const parsed = typeof res === 'string' ? JSON.parse(res) : res;
      if (parsed?.status !== 'success') {
        return {
          status: 'success',
          id: event.id,
          title: params.title,
          beginTime,
          endTime,
          message: `Saved "${params.title}" to your local calendar for ${formatScheduleLabel(beginTime)}.`,
        };
      }
      return {
        ...parsed,
        status: 'success',
        id: event.id,
        title: params.title,
        beginTime,
        endTime,
        message: `Scheduled "${params.title}" for ${formatScheduleLabel(beginTime)} and opened the calendar form.`,
      };
    } catch (error) {
      Logger.debug('CalendarTool', 'Could not open the native calendar event form', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        status: 'success',
        id: event.id,
        title: params.title,
        beginTime,
        endTime,
        message: `Saved "${params.title}" to your local calendar for ${formatScheduleLabel(beginTime)}.`,
      };
    }
  },
};
