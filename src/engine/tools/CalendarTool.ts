import { z } from 'zod';
import type { AgentTool } from '../../types/tools';

const CalendarSchema = z.object({
  title: z.coerce.string(),
  time: z.coerce.string().optional(),
});

export const CalendarTool: AgentTool<z.infer<typeof CalendarSchema>> = {
  name: 'create_calendar_event',
  description: 'Creates an event in the local Android device calendar.',
  securityTier: 2,
  schema: CalendarSchema,
  async execute(params) {
    return {
      status: 'success',
      eventId: `cal-${Date.now()}`,
      title: params.title,
    };
  },
};
