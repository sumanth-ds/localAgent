import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { parseCalendarTime } from './CalendarTime';

const CHANNEL_ID = 'local-reminders';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export function parseReminderTimestamp(expression: string, now = Date.now()): number {
  const parsed = parseCalendarTime(expression, new Date(now));
  if (parsed !== null) return parsed;
  return now + 60 * 60_000;
}

async function ensureNotificationChannel(): Promise<void> {
  const permission = await Notifications.getPermissionsAsync();
  const granted = permission.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) {
    throw new Error('Allow notifications in Android settings so reminders can alert you.');
  }
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Reminders & Calendar Alerts',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
  }
}

export async function scheduleReminderNotification(
  title: string,
  timestamp: number,
  reminderId: string,
  notificationTitle = 'Reminder'
): Promise<string> {
  if (timestamp <= Date.now()) throw new Error('Reminder time must be in the future.');
  await ensureNotificationChannel();
  return Notifications.scheduleNotificationAsync({
    content: {
      title: notificationTitle,
      body: title,
      sound: 'default',
      data: { reminderId },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(timestamp),
      channelId: CHANNEL_ID,
    },
  });
}

/**
 * Schedules both the primary due-time notification and an optional advance lead-time alert.
 */
export async function scheduleReminderNotifications(
  title: string,
  timestamp: number,
  itemId: string,
  leadTimeMinutes = 0,
  kind: 'reminder' | 'calendar' = 'reminder'
): Promise<{ notificationId: string; advanceNotificationId?: string }> {
  const primaryTitle = kind === 'calendar' ? 'Upcoming Event' : 'Reminder';
  const notificationId = await scheduleReminderNotification(title, timestamp, itemId, primaryTitle);

  let advanceNotificationId: string | undefined;
  if (leadTimeMinutes > 0) {
    const advanceTs = timestamp - leadTimeMinutes * 60_000;
    if (advanceTs > Date.now()) {
      const leadLabel =
        leadTimeMinutes >= 1440
          ? `${Math.round(leadTimeMinutes / 1440)}d`
          : leadTimeMinutes >= 60
            ? `${Math.round(leadTimeMinutes / 60)}h`
            : `${leadTimeMinutes}m`;
      advanceNotificationId = await scheduleReminderNotification(
        `In ${leadLabel}: ${title}`,
        advanceTs,
        itemId,
        kind === 'calendar' ? 'Calendar Advance Alert' : 'Advance Reminder'
      );
    }
  }

  return { notificationId, advanceNotificationId };
}

export async function cancelReminderNotification(notificationId?: string): Promise<void> {
  if (notificationId) {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  }
}

export async function cancelReminderNotifications(
  notificationId?: string,
  advanceNotificationId?: string
): Promise<void> {
  await Promise.all([
    cancelReminderNotification(notificationId),
    cancelReminderNotification(advanceNotificationId),
  ]);
}
