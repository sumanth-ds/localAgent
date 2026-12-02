import type { RecurrenceRule, ReminderPriority } from './calendar';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type NoteCategory = 'note' | 'task' | 'meeting';

export interface NoteChecklistItem {
  id: string;
  text: string;
  isCompleted: boolean;
}

export interface MeetingNoteMeta {
  summary?: string;
  decisions: string[];
  actionItems: string[];
  participants?: string[];
  originalTranscript?: string;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  category: NoteCategory;
  tags: string[];
  isPinned: boolean;
  createdAt: number;
  updatedAt: number;
  priority?: TaskPriority;
  dueDate?: string;
  isCompleted?: boolean;
  completedAt?: number;
  checklist?: NoteChecklistItem[];
  meetingMeta?: MeetingNoteMeta;
}

export interface TaskItem {
  id: string;
  title: string;
  description?: string;
  priority: TaskPriority;
  dueDate?: string;
  isCompleted: boolean;
  createdAt: number;
  completedAt?: number;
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

export interface MeetingNoteItem {
  id: string;
  title: string;
  summary: string;
  decisions: string[];
  actionItems: string[];
  createdAt: number;
}
