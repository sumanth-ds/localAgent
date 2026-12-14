import { useRemindersStore } from '../../state/useRemindersStore';
import { useCalendarStore } from '../../state/useCalendarStore';
import { useNotesStore } from '../../state/useNotesStore';
import { NotificationSkill } from '../skills/NotificationSkill';
import type { ReminderItem } from '../../types/entities';
import type { CalendarEventItem } from '../../types/calendar';

export interface DailyBriefingReport {
  greeting: string;
  dateLabel: string;
  upcomingEvents: CalendarEventItem[];
  dueReminders: ReminderItem[];
  notesCount: number;
  notificationSummary: string;
  summaryText: string;
  generatedAt: number;
}

function getGreeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export async function generateDailyBriefing(now = Date.now()): Promise<DailyBriefingReport> {
  const date = new Date(now);
  const greeting = getGreeting(date.getHours());
  const dateLabel = date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const startOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const endOfDay = startOfDay + 24 * 60 * 60 * 1000 - 1;

  const calendarEvents = useCalendarStore.getState().getEventsForRange(startOfDay, endOfDay);
  const dueReminders = useRemindersStore
    .getState()
    .reminders.filter((r) => !r.completedAt && (!r.timestamp || r.timestamp <= endOfDay));
  const notesCount = useNotesStore.getState().notes.length;

  let notificationSummary = 'No unread notifications.';
  try {
    const notifSkill = new NotificationSkill();
    const res = await notifSkill.execute('summarize', {});
    if (res.success && res.message) {
      notificationSummary = res.message;
    }
  } catch {
    notificationSummary = 'Notifications unavailable.';
  }

  const lines: string[] = [
    `${greeting}! Here is your offline briefing for ${dateLabel}:`,
    `• Calendar: ${calendarEvents.length} event(s) today.`,
    `• Reminders: ${dueReminders.length} pending reminder(s).`,
    `• Notes: ${notesCount} saved note(s).`,
    `• Notifications: ${notificationSummary}`,
  ];

  if (calendarEvents.length > 0) {
    lines.push(
      'Upcoming events: ' +
        calendarEvents
          .slice(0, 3)
          .map((e) => `${e.title} (${new Date(e.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`)
          .join(', ')
    );
  }

  if (dueReminders.length > 0) {
    lines.push(
      'Top reminders: ' +
        dueReminders
          .slice(0, 3)
          .map((r) => r.title)
          .join(', ')
    );
  }

  return {
    greeting,
    dateLabel,
    upcomingEvents: calendarEvents,
    dueReminders,
    notesCount,
    notificationSummary,
    summaryText: lines.join('\n'),
    generatedAt: now,
  };
}
