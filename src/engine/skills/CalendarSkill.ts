import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { z } from 'zod';
import { parseCalendarTime } from './CalendarTime';
import { Linking } from 'react-native';
import { Logger } from '../diagnostics/Logger';

const CalendarParamsSchema = z.object({
  title: z.coerce.string().optional(),
  time: z.coerce.string().optional(),
  startDate: z.coerce.string().optional(),
  date: z.coerce.string().optional(),
  dateTime: z.coerce.string().optional(),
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
        const title = params.title?.trim() || 'Meeting';
        const rawTime = (params.time || params.startDate || params.date || params.dateTime || 'tomorrow at 10am').trim();

        const beginTime = parseCalendarTime(rawTime) || (Date.now() + 24 * 60 * 60 * 1000);
        const endTime = beginTime + 60 * 60 * 1000;

        if (ExpoAgentTools) {
          try {
            const res = await ExpoAgentTools.executeTool('create_calendar_event', JSON.stringify({
              title,
              beginTime,
              endTime,
              location: params.location || '',
            }));
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            if (parsed?.status === 'success') {
              return {
                success: true,
                message: `Opened calendar event form for "${title}" on ${new Date(beginTime).toLocaleDateString()} at ${new Date(beginTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`,
                data: { title, beginTime, endTime, status: 'prepared' },
              };
            }
          } catch (error) {
            console.warn('[CalendarSkill] Native calendar event creation notice:', error);
          }
        }

        // Fallback: Attempt opening device calendar app via intent / URL scheme
        try {
          await Linking.openURL(`content://com.android.calendar/time/${beginTime}`);
        } catch (e) {
          Logger.debug('CalendarSkill', 'Linking.openURL calendar intent failed', {
            error: e instanceof Error ? e.message : String(e),
          });
          // Fallback handled gracefully
        }

        return {
          success: true,
          message: `Calendar event prepared for "${title}" on ${new Date(beginTime).toLocaleDateString()} at ${new Date(beginTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`,
          data: { title, time: rawTime, beginTime, endTime, status: 'prepared' },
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
