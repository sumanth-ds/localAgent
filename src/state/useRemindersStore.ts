import { create } from 'zustand';
import type { ReminderItem } from '../types/entities';

interface RemindersStore {
  reminders: ReminderItem[];
  addReminder: (title: string, dueTime: string, timestamp?: number) => ReminderItem;
  setNotificationId: (id: string, notificationId: string) => void;
  snoozeReminder: (id: string, minutes?: number) => boolean;
  cancelReminder: (id: string) => boolean;
  markTriggered: (id: string) => void;
  clearAll: () => void;
}

export const useRemindersStore = create<RemindersStore>((set, _get) => ({
  reminders: [],

  addReminder: (title, dueTime, timestamp) => {
    const computedTs = timestamp || Date.now() + 3600000;
    const newReminder: ReminderItem = {
      id: `rem-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      title: title.trim(),
      dueTime,
      timestamp: computedTs,
      isTriggered: false,
      isSnoozed: false,
      createdAt: Date.now(),
    };
    set((state) => ({ reminders: [newReminder, ...state.reminders] }));
    return newReminder;
  },

  setNotificationId: (id, notificationId) => set((state) => ({
    reminders: state.reminders.map((reminder) => reminder.id === id ? { ...reminder, notificationId } : reminder),
  })),

  snoozeReminder: (id, minutes = 10) => {
    let found = false;
    set((state) => {
      const updated = state.reminders.map((r) => {
        if (r.id === id) {
          found = true;
          return {
            ...r,
            isSnoozed: true,
            timestamp: r.timestamp + minutes * 60000,
            dueTime: `Snoozed (+${minutes}m)`,
          };
        }
        return r;
      });
      return { reminders: updated };
    });
    return found;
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
      return { reminders: filtered };
    });
    return found;
  },

  markTriggered: (id) => {
    set((state) => ({
      reminders: state.reminders.map((r) =>
        r.id === id ? { ...r, isTriggered: true } : r
      ),
    }));
  },

  clearAll: () => set({ reminders: [] }),
}));
