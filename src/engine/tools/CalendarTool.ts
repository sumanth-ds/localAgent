import { z } from 'zod';
import type { AgentTool } from '../../types/tools';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import { parseCalendarTime } from '../skills/CalendarTime';

const CalendarSchema = z.object({
  title: z.coerce.string(),
  time: z.coerce.string(),
});

export const CalendarTool: AgentTool<z.infer<typeof CalendarSchema>> = {
  name: 'create_calendar_event',
  description: 'Creates an event in the local Android device calendar.',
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
    if (!ExpoAgentTools) {
      return {
        status: 'failed',
        code: 'UNSUPPORTED',
        message: 'Calendar integration is unavailable on this device. No event was created.',
      };
    }
    try {
      const endTime = beginTime + 60 * 60 * 1000;
      const res = await ExpoAgentTools.executeTool('create_calendar_event', JSON.stringify({
        ...params,
        beginTime,
        endTime,
      }));
      const parsed = typeof res === 'string' ? JSON.parse(res) : res;
      if (parsed?.status !== 'success') {
        return {
          status: 'failed',
          code: parsed?.status || 'TOOL_ERROR',
          message: parsed?.message || 'Could not open the calendar event form. No event was created.',
        };
      }
      return {
        ...parsed,
        status: 'success',
        title: params.title,
        message: `Opened the calendar form for "${params.title}". Review the details and save it in your calendar app.`,
      };
    } catch (error) {
      console.warn('[CalendarTool] Could not open the calendar event form:', error);
      return {
        status: 'failed',
        code: 'TOOL_ERROR',
        message: 'Could not open the calendar event form. No event was created.',
      };
    }
  },
};
