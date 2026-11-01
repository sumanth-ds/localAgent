import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { z } from 'zod';
import { parseCalendarTime } from './CalendarTime';

const CalendarParamsSchema = z.object({
  title: z.coerce.string().optional(),
  time: z.coerce.string().optional(),
  location: z.coerce.string().optional(),
  eventId: z.coerce.string().optional(),
  reason: z.coerce.string().optional(),
});

export class CalendarSkill extends BaseSkill<z.infer<typeof CalendarParamsSchema>> {
  id = 'calendar' as const;
  name = 'Calendar';
  description = 'Prepare a calendar event in the local Android calendar app for user review.';
  category = 'organization' as const;
  supportedActions = ['create'];
  requiredPermissions = [];
  securityTier = 2 as const;
  schema = CalendarParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof CalendarParamsSchema>): Promise<SkillActionResult> {
    switch (action) {
      case 'create': {
        const title = params.title || 'Meeting';
        if (!params.time) {
          return {
            success: false,
            message: 'Please specify the event title and date or time for the calendar event.',
            suggestedFollowUp: 'What time would you like to schedule it for?',
          };
        }

        const beginTime = parseCalendarTime(params.time);
        if (beginTime === null) {
          return {
            success: false,
            message: `I couldn't determine the date and time for "${params.time}". No calendar event was opened.`,
            error: 'INVALID_ARGUMENT',
            suggestedFollowUp: 'Please provide a specific date and time.',
          };
        }
        if (!ExpoAgentTools) {
          return {
            success: false,
            message: 'Calendar integration is unavailable on this device. No event was created.',
            error: 'UNSUPPORTED',
          };
        }
        const endTime = beginTime + 60 * 60 * 1000;
        try {
          const res = await ExpoAgentTools.executeTool('create_calendar_event', JSON.stringify({
            title,
            beginTime,
            endTime,
          }));
          const parsed = typeof res === 'string' ? JSON.parse(res) : res;
          if (parsed?.status !== 'success') {
            return {
              success: false,
              message: parsed?.message || 'Could not open the calendar event form. No event was created.',
              error: parsed?.status || 'TOOL_ERROR',
            };
          }
          return {
            success: true,
            message: `Opened the calendar form for "${title}". Review the details and save it in your calendar app.`,
            data: { title, time: params.time, status: 'prepared' },
          };
        } catch (error) {
          console.warn('[CalendarSkill] Could not open the calendar event form:', error);
          return {
            success: false,
            message: 'Could not open the calendar event form. No event was created.',
            error: 'TOOL_ERROR',
          };
        }
      }
      default:
        throw new Error(`Unsupported calendar action: ${action}`);
    }
  }
}
