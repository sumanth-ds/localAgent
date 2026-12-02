export type RecurrenceRule = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';

export type ReminderPriority = 'low' | 'normal' | 'high';

export interface CalendarEventItem {
  id: string;
  title: string;
  startTime: number;
  endTime: number;
  allDay?: boolean;
  location?: string;
  description?: string;
  recurrence: RecurrenceRule;
  leadTimeMinutes: number;
  notificationId?: string;
  advanceNotificationId?: string;
  createdAt: number;
  updatedAt: number;
}

export const LEAD_TIME_OPTIONS: ReadonlyArray<{ label: string; minutes: number }> = [
  { label: 'At time', minutes: 0 },
  { label: '5m before', minutes: 5 },
  { label: '15m before', minutes: 15 },
  { label: '30m before', minutes: 30 },
  { label: '1h before', minutes: 60 },
  { label: '1d before', minutes: 1440 },
];

export const RECURRENCE_OPTIONS: ReadonlyArray<{ label: string; value: RecurrenceRule }> = [
  { label: 'Once', value: 'none' },
  { label: 'Daily', value: 'daily' },
  { label: 'Weekdays', value: 'weekdays' },
  { label: 'Weekly', value: 'weekly' },
  { label: 'Monthly', value: 'monthly' },
];
