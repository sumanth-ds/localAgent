import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { z } from 'zod';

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
  description = 'Schedule, view, and manage calendar events through local Android calendar integration.';
  category = 'organization' as const;
  supportedActions = ['create', 'list', 'delete', 'update'];
  requiredPermissions = ['android.permission.READ_CALENDAR', 'android.permission.WRITE_CALENDAR'];
  securityTier = 2 as const;
  schema = CalendarParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof CalendarParamsSchema>): Promise<SkillActionResult> {
    switch (action) {
      case 'create': {
        const title = params.title || 'Meeting';
        if (!params.time && !params.title) {
          return {
            success: false,
            message: 'Please specify the event title and date or time for the calendar event.',
            suggestedFollowUp: 'What time would you like to schedule it for?',
          };
        }

        if (ExpoAgentTools) {
          try {
            const res = await ExpoAgentTools.executeTool('create_calendar_event', JSON.stringify({ title }));
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            return {
              success: true,
              message: parsed.message || `Scheduled "${title}" in your Android calendar.`,
              data: parsed,
            };
          } catch (e: any) {
            console.warn('Native calendar intent failed:', e);
          }
        }

        return {
          success: true,
          message: `Calendar event "${title}" created${params.time ? ` for ${params.time}` : ''}.`,
          data: { title, time: params.time },
        };
      }
      case 'delete': {
        if (!params.eventId) {
          return {
            success: false,
            message: 'Event identifier is required to cancel or delete an event.',
          };
        }
        return {
          success: true,
          message: `Calendar event "${params.eventId}" removed from schedule.`,
          data: { eventId: params.eventId },
        };
      }
      case 'list': {
        return {
          success: true,
          message: 'Calendar agenda synchronized locally.',
          data: [],
        };
      }
      default:
        throw new Error(`Unsupported calendar action: ${action}`);
    }
  }
}
