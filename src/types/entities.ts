import type { RecurrenceRule, ReminderPriority } from './calendar';

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  tags: string[];
  isPinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ReminderItem {
  id: string;
  title: string;
  dueTime: string;
  timestamp: number;
  isTriggered: boolean;
  isSnoozed: boolean;
  createdAt: number;
  notificationId?: string;
  advanceNotificationId?: string;
  leadTimeMinutes?: number;
  recurrence?: RecurrenceRule;
  priority?: ReminderPriority;
  notes?: string;
  isCompleted?: boolean;
  completedAt?: number;
}
