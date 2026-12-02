import { create } from 'zustand';
import * as FileSystem from 'expo-file-system/legacy';
import type { CalendarEventItem, RecurrenceRule } from '../types/calendar';
import { computeNextRecurrenceTimestamp } from '../engine/skills/CalendarTime';
import { Logger } from '../engine/diagnostics/Logger';

const CALENDAR_FILE = `${FileSystem.documentDirectory || ''}local-calendar-v1.json`;
let writeQueue = Promise.resolve();

function persistEvents(events: CalendarEventItem[]): void {
  if (!FileSystem.documentDirectory) return;
  writeQueue = writeQueue
    .then(() => FileSystem.writeAsStringAsync(CALENDAR_FILE, JSON.stringify(events)))
    .catch((err: unknown) => {
      Logger.debug('useCalendarStore', 'Failed to persist calendar events', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
}

export interface AddCalendarEventInput {
  title: string;
  startTime: number;
  endTime?: number;
  allDay?: boolean;
  location?: string;
  description?: string;
  recurrence?: RecurrenceRule;
  leadTimeMinutes?: number;
}

interface CalendarStore {
  events: CalendarEventItem[];
  hydrated: boolean;
  hydrate: () => Promise<void>;
  addEvent: (input: AddCalendarEventInput) => CalendarEventItem;
  updateEvent: (
    id: string,
    patch: Partial<Omit<CalendarEventItem, 'id' | 'createdAt'>>
  ) => CalendarEventItem | undefined;
  setNotificationIds: (id: string, notificationId: string, advanceNotificationId?: string) => void;
  deleteEvent: (id: string) => CalendarEventItem | undefined;
  getEventsForRange: (startMs: number, endMs: number) => CalendarEventItem[];
  clearAll: () => void;
}

export const useCalendarStore = create<CalendarStore>((set, get) => ({
  events: [],
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated || !FileSystem.documentDirectory) {
      if (!get().hydrated) set({ hydrated: true });
      return;
    }
    try {
      const info = await FileSystem.getInfoAsync(CALENDAR_FILE);
      if (info.exists) {
        const raw = await FileSystem.readAsStringAsync(CALENDAR_FILE);
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          set({ events: parsed as CalendarEventItem[], hydrated: true });
          return;
        }
      }
    } catch (err: unknown) {
      Logger.debug('useCalendarStore', 'Failed to hydrate calendar events', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
    set({ hydrated: true });
  },

  addEvent: (input) => {
    const now = Date.now();
    const duration = Math.max(15 * 60_000, (input.endTime ?? input.startTime + 60 * 60_000) - input.startTime);
    const event: CalendarEventItem = {
      id: `cal-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: input.title.trim() || 'Meeting',
      startTime: input.startTime,
      endTime: input.endTime ?? input.startTime + duration,
      allDay: input.allDay ?? false,
      location: input.location?.trim() || undefined,
      description: input.description?.trim() || undefined,
      recurrence: input.recurrence ?? 'none',
      leadTimeMinutes: input.leadTimeMinutes ?? 15,
      createdAt: now,
      updatedAt: now,
    };
    set((state) => {
      const next = [...state.events, event].sort((a, b) => a.startTime - b.startTime);
      persistEvents(next);
      return { events: next };
    });
    return event;
  },

  updateEvent: (id, patch) => {
    let updated: CalendarEventItem | undefined;
    set((state) => {
      const next = state.events
        .map((ev) => {
          if (ev.id === id) {
            updated = { ...ev, ...patch, updatedAt: Date.now() };
            return updated;
          }
          return ev;
        })
        .sort((a, b) => a.startTime - b.startTime);
      if (updated) persistEvents(next);
      return { events: next };
    });
    return updated;
  },

  setNotificationIds: (id, notificationId, advanceNotificationId) =>
    set((state) => {
      const next = state.events.map((ev) =>
        ev.id === id ? { ...ev, notificationId, advanceNotificationId, updatedAt: Date.now() } : ev
      );
      persistEvents(next);
      return { events: next };
    }),

  deleteEvent: (id) => {
    let removed: CalendarEventItem | undefined;
    set((state) => {
      const next = state.events.filter((ev) => {
        if (ev.id === id) {
          removed = ev;
          return false;
        }
        return true;
      });
      if (removed) persistEvents(next);
      return { events: next };
    });
    return removed;
  },

  getEventsForRange: (startMs, endMs) => {
    const results: CalendarEventItem[] = [];
    for (const ev of get().events) {
      const duration = Math.max(60_000, ev.endTime - ev.startTime);
      if (ev.recurrence === 'none') {
        if (ev.endTime >= startMs && ev.startTime <= endMs) {
          results.push(ev);
        }
        continue;
      }

      let cursor: number | null = ev.startTime;
      let guard = 0;
      while (cursor !== null && cursor <= endMs && guard < 400) {
        guard += 1;
        const occEnd = cursor + duration;
        if (occEnd >= startMs && cursor <= endMs) {
          results.push({
            ...ev,
            startTime: cursor,
            endTime: occEnd,
          });
        }
        cursor = computeNextRecurrenceTimestamp(cursor, ev.recurrence);
      }
    }
    return results.sort((a, b) => a.startTime - b.startTime);
  },

  clearAll: () => {
    persistEvents([]);
    set({ events: [] });
  },
}));
