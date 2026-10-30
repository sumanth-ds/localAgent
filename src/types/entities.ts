export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  tags: string[];
  isPinned: boolean;
  createdAt: number;
  updatedAt: number;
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
}

export interface MeetingNoteItem {
  id: string;
  title: string;
  summary: string;
  decisions: string[];
  actionItems: string[];
  createdAt: number;
}
