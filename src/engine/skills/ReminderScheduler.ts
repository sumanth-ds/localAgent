import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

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
  const text = expression.trim().toLowerCase();
  const inMatch = text.match(/\bin\s+(\d+)\s+(minutes?|mins?|hours?|hrs?|days?)\b/);
  if (inMatch) {
    const unit = inMatch[2].startsWith('min') ? 60_000 : inMatch[2].startsWith('h') ? 3_600_000 : 86_400_000;
    return now + Number(inMatch[1]) * unit;
  }

  const timeMatch = text.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
  const date = new Date(now);
  if (/\btomorrow\b/.test(text)) date.setDate(date.getDate() + 1);
  if (/\bnext day\b/.test(text)) date.setDate(date.getDate() + 1);
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const minute = Number(timeMatch[2] || 0);
    if (timeMatch[3] === 'pm' && hour < 12) hour += 12;
    if (timeMatch[3] === 'am' && hour === 12) hour = 0;
    date.setHours(hour, minute, 0, 0);
    if (date.getTime() <= now && !/\btomorrow\b|\bnext day\b/.test(text)) date.setDate(date.getDate() + 1);
    return date.getTime();
  }

  const parsedDate = Date.parse(expression);
  if (Number.isFinite(parsedDate) && parsedDate > now) return parsedDate;
  if (/\btomorrow\b/.test(text)) {
    date.setHours(9, 0, 0, 0);
    return date.getTime();
  }
  return now + 60 * 60_000;
}

export async function scheduleReminderNotification(title: string, timestamp: number, reminderId: string): Promise<string> {
  if (timestamp <= Date.now()) throw new Error('Reminder time must be in the future.');
  const permission = await Notifications.getPermissionsAsync();
  const granted = permission.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) throw new Error('Allow notifications in Android settings so reminders can alert you.');
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Reminders',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
  }
  return Notifications.scheduleNotificationAsync({
    content: {
      title: 'Reminder',
      body: title,
      sound: 'default',
      data: { reminderId },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(timestamp), channelId: CHANNEL_ID },
  });
}

export async function cancelReminderNotification(notificationId?: string): Promise<void> {
  if (notificationId) await Notifications.cancelScheduledNotificationAsync(notificationId);
}
