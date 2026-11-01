import { z } from 'zod';
import type { AgentTool, ToolContext } from '../../types/tools';

const DeleteEventSchema = z.object({
  eventId: z.coerce.string(),
  reason: z.coerce.string().optional(),
});

export const DeleteEventTool: AgentTool<z.infer<typeof DeleteEventSchema>> = {
  name: 'delete_calendar_event',
  description: 'Deletes a calendar event permanently. Requires explicit biometric or interactive user confirmation.',
  securityTier: 3, // High-Risk / Irreversible
  schema: DeleteEventSchema,
  async execute(params, context: ToolContext) {
    if (!context.isConfirmedByUser) {
      throw new Error('Action rejected: Tier 3 execution requires interactive user confirmation.');
    }
    return {
      status: 'failed',
      code: 'UNSUPPORTED',
      message: 'Calendar event deletion is not available yet. No event was deleted.',
    };
  },
};
