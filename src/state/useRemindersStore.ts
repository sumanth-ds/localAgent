import { create } from 'zustand';
import * as FileSystem from 'expo-file-system/legacy';
import type { ReminderItem } from '../types/entities';
import type { RecurrenceRule, ReminderPriority } from '../types/calendar';
import { computeNextRecurrenceTimestamp, formatScheduleLabel } from '../engine/skills/CalendarTime';
import { Logger } from '../engine/diagnostics/Logger';

const REMINDERS_FILE = `${FileSystem.documentDirectory || ''}local-reminders-v1.json`;
let writeQueue = Promise.resolve();

function persistReminders(reminders: ReminderItem[]): void {
  if (!FileSystem.documentDirectory) return;
  writeQueue = writeQueue
    .then(() => FileSystem.writeAsStringAsync(REMINDERS_FILE, JSON.stringify(reminders)))
    .catch((err: unknown) => {
      Logger.debug('useRemindersStore', 'Failed to persist reminders', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
}

export interface AddReminderOptions {
  recurrence?: RecurrenceRule;
  leadTimeMinutes?: number;
  priority?: ReminderPriority;
  notes?: string;
}

interface RemindersStore {
  reminders: ReminderItem[];
  hydrated: boolean;
  hydrate: () => Promise<void>;
  addReminder: (
    title: string,
    dueTime: string,
    timestamp?: number,
    options?: AddReminderOptions
  ) => ReminderItem;
  updateReminder: (
    id: string,
    patch: Partial<Omit<ReminderItem, 'id' | 'createdAt'>>
  ) => ReminderItem | undefined;
  setNotificationId: (id: string, notificationId: string) => void;
  setNotificationIds: (id: string, notificationId: string, advanceNotificationId?: string) => void;
  snoozeReminder: (id: string, minutes?: number) => boolean;
  completeReminder: (id: string) => { completed?: ReminderItem; nextOccurrence?: ReminderItem };
  cancelReminder: (id: string) => boolean;
  markTriggered: (id: string) => void;
  clearAll: () => void;
}

export const useRemindersStore = create<RemindersStore>((set, get) => ({
  reminders: [],
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated || !FileSystem.documentDirectory) {
      if (!get().hydrated) set({ hydrated: true });
      return;
    }
    try {
      const info = await FileSystem.getInfoAsync(REMINDERS_FILE);
      if (info.exists) {
        const raw = await FileSystem.readAsStringAsync(REMINDERS_FILE);
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          set({ reminders: parsed as ReminderItem[], hydrated: true });
          return;
        }
      }
    } catch (err: unknown) {
      Logger.debug('useRemindersStore', 'Failed to hydrate reminders', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
    set({ hydrated: true });
  },

  addReminder: (title, dueTime, timestamp, options) => {
    const computedTs = timestamp || Date.now() + 3_600_000;
    const newReminder: ReminderItem = {
      id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      dueTime,
      timestamp: computedTs,
      isTriggered: false,
      isSnoozed: false,
      createdAt: Date.now(),
      recurrence: options?.recurrence ?? 'none',
      leadTimeMinutes: options?.leadTimeMinutes ?? 0,
      priority: options?.priority ?? 'normal',
      notes: options?.notes?.trim() || undefined,
      isCompleted: false,
    };
    set((state) => {
      const next = [newReminder, ...state.reminders];
      persistReminders(next);
      return { reminders: next };
    });
    return newReminder;
  },

  updateReminder: (id, patch) => {
    let updatedItem: ReminderItem | undefined;
    set((state) => {
      const next = state.reminders.map((r) => {
        if (r.id === id) {
          updatedItem = { ...r, ...patch };
          return updatedItem;
        }
        return r;
      });
      if (updatedItem) persistReminders(next);
      return { reminders: next };
    });
    return updatedItem;
  },

  setNotificationId: (id, notificationId) =>
    set((state) => {
      const next = state.reminders.map((reminder) =>
        reminder.id === id ? { ...reminder, notificationId } : reminder
      );
      persistReminders(next);
      return { reminders: next };
    }),

  setNotificationIds: (id, notificationId, advanceNotificationId) =>
    set((state) => {
      const next = state.reminders.map((reminder) =>
        reminder.id === id
          ? { ...reminder, notificationId, advanceNotificationId }
          : reminder
      );
      persistReminders(next);
      return { reminders: next };
    }),

  snoozeReminder: (id, minutes = 10) => {
    let found = false;
    set((state) => {
      const now = Date.now();
      const updated = state.reminders.map((r) => {
        if (r.id === id) {
          found = true;
          const baseTs = Math.max(r.timestamp, now);
          return {
            ...r,
            isSnoozed: true,
            isTriggered: false,
            timestamp: baseTs + minutes * 60_000,
            dueTime: `Snoozed (+${minutes}m)`,
          };
        }
        return r;
      });
      if (found) persistReminders(updated);
      return { reminders: updated };
    });
    return found;
  },

  completeReminder: (id) => {
    const target = get().reminders.find((r) => r.id === id);
    if (!target) return {};

    const now = Date.now();
    const completedItem: ReminderItem = {
      ...target,
      isCompleted: true,
      completedAt: now,
    };

    let nextOccurrence: ReminderItem | undefined;
    const recurrence = target.recurrence ?? 'none';
    if (recurrence !== 'none') {
      let nextTs = computeNextRecurrenceTimestamp(target.timestamp, recurrence);
      while (nextTs !== null && nextTs <= now) {
        nextTs = computeNextRecurrenceTimestamp(nextTs, recurrence);
      }
      if (nextTs !== null) {
        nextOccurrence = {
          id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: target.title,
          dueTime: formatScheduleLabel(nextTs, now),
          timestamp: nextTs,
          isTriggered: false,
          isSnoozed: false,
          createdAt: now,
          recurrence,
          leadTimeMinutes: target.leadTimeMinutes ?? 0,
          priority: target.priority ?? 'normal',
          notes: target.notes,
          isCompleted: false,
        };
      }
    }

    set((state) => {
      const mapped = state.reminders.map((r) => (r.id === id ? completedItem : r));
      const next = nextOccurrence ? [nextOccurrence, ...mapped] : mapped;
      persistReminders(next);
      return { reminders: next };
    });

    return { completed: completedItem, nextOccurrence };
  },

  cancelReminder: (id) => {
    let found = false;
    set((state) => {
      const filtered = state.reminders.filter((r) => {
        if (r.id === id) {
          found = true;
          return false;
        }
        return true;
      });
      if (found) persistReminders(filtered);
      return { reminders: filtered };
    });
    return found;
  },

  markTriggered: (id) => {
    set((state) => {
      const next = state.reminders.map((r) =>
        r.id === id ? { ...r, isTriggered: true } : r
      );
      persistReminders(next);
      return { reminders: next };
    });
  },

  clearAll: () => {
    persistReminders([]);
    set({ reminders: [] });
  },
}));
