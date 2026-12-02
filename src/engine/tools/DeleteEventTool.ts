import { z } from 'zod';
import type { AgentTool, ToolContext } from '../../types/tools';
import { useCalendarStore } from '../../state/useCalendarStore';
import { cancelReminderNotifications } from '../skills/ReminderScheduler';
import { Logger } from '../diagnostics/Logger';

const DeleteEventSchema = z.object({
  eventId: z.coerce.string(),
  reason: z.coerce.string().optional(),
});

export const DeleteEventTool: AgentTool<z.infer<typeof DeleteEventSchema>> = {
  name: 'delete_calendar_event',
  description: 'Deletes a local calendar event permanently. Requires explicit biometric or interactive user confirmation.',
  securityTier: 3,
  schema: DeleteEventSchema,
  async execute(params, context: ToolContext) {
    if (!context.isConfirmedByUser) {
      throw new Error('Action rejected: Tier 3 execution requires interactive user confirmation.');
    }
    const store = useCalendarStore.getState();
    const target =
      store.events.find((e) => e.id === params.eventId) ||
      store.events.find((e) => e.title.toLowerCase() === params.eventId.toLowerCase());

    if (!target) {
      return {
        status: 'failed',
        code: 'NOT_FOUND',
        message: `Calendar event "${params.eventId}" was not found. No event was deleted.`,
      };
    }

    await cancelReminderNotifications(target.notificationId, target.advanceNotificationId).catch((err: unknown) => {
      Logger.debug('DeleteEventTool', 'Failed to cancel event notifications', {
        error: err instanceof Error ? err.message : String(err),
      });
    });

    store.deleteEvent(target.id);
    return {
      status: 'success',
      deletedId: target.id,
      title: target.title,
      message: `Deleted calendar event "${target.title}".`,
    };
  },
};
