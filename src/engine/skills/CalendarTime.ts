import type { RecurrenceRule } from '../../types/calendar';

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const MONTH_MAP: Record<string, number> = {
  january: 0,
  jan: 0,
  february: 1,
  feb: 1,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  may: 4,
  june: 5,
  jun: 5,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  october: 9,
  oct: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

interface ParsedTimeOfDay {
  hour: number;
  minute: number;
}

function extractTimeOfDay(text: string): ParsedTimeOfDay | null {
  const amPmMatch = text.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (amPmMatch) {
    let hour = Number(amPmMatch[1]);
    const minute = Number(amPmMatch[2] || 0);
    if (hour > 12 || minute > 59) return null;
    const period = amPmMatch[3].toLowerCase();
    if (period === 'pm' && hour < 12) hour += 12;
    if (period === 'am' && hour === 12) hour = 0;
    return { hour, minute };
  }

  const twentyFourMatch = text.match(/\b(?:at\s+)?(\d{1,2}):(\d{2})\b/);
  if (twentyFourMatch) {
    const hour = Number(twentyFourMatch[1]);
    const minute = Number(twentyFourMatch[2]);
    if (hour <= 23 && minute <= 59) return { hour, minute };
  }

  const bareAtMatch = text.match(/\bat\s+(\d{1,2})\b(?!\s*(?:min|minute|minutes|hour|hours|hr|hrs|day|days))/i);
  if (bareAtMatch) {
    const hour = Number(bareAtMatch[1]);
    if (hour <= 23) return { hour, minute: 0 };
  }

  if (/\btonight\b/i.test(text)) return { hour: 20, minute: 0 };
  if (/\bthis evening\b|\bevening\b/i.test(text)) return { hour: 18, minute: 0 };
  if (/\bthis afternoon\b|\bafternoon\b/i.test(text)) return { hour: 14, minute: 0 };
  if (/\bthis morning\b|\bmorning\b/i.test(text)) return { hour: 9, minute: 0 };
  if (/\bnoon\b|\bmidday\b/i.test(text)) return { hour: 12, minute: 0 };

  return null;
}

/**
 * Extracts an advance lead-time in minutes from phrases like "15 minutes before" or "1 hour ahead".
 */
export function parseLeadTimeMinutes(expression: string): number {
  const match = expression.match(/\b(\d+)\s*(?:m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)\s+(?:before|prior|ahead|in advance)\b/i);
  if (!match) return 0;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const unitText = match[0].toLowerCase();
  if (/\b\d+\s*(?:d|day|days)\b/.test(unitText)) return amount * 1440;
  if (/\b\d+\s*(?:h|hr|hrs|hour|hours)\b/.test(unitText)) return amount * 60;
  return amount;
}

/**
 * Parses natural-language and ISO date/time strings into a future epoch timestamp (ms).
 * Returns null if the expression cannot be resolved to a future timestamp.
 */
export function parseCalendarTime(value: string, now = new Date()): number | null {
  const raw = value.trim();
  if (!raw) return null;
  const text = raw.toLowerCase();
  const nowMs = now.getTime();

  // 1. Relative offsets: "in 15 minutes", "in 2 hours", "in 3 days", "+30m"
  const inMatch = text.match(/\bin\s+(\d+)\s+(minutes?|mins?|m|hours?|hrs?|h|days?|d)\b/);
  if (inMatch) {
    const qty = Number(inMatch[1]);
    const unit = inMatch[2];
    const mult = unit.startsWith('m') ? 60_000 : unit.startsWith('h') ? 3_600_000 : 86_400_000;
    return qty > 0 ? nowMs + qty * mult : null;
  }

  // 2. ISO or full parsable date string (e.g. "2026-12-03T15:00:00Z")
  if (/^\d{4}-\d{2}-\d{2}/.test(raw) || /\b\d{4}\b/.test(raw)) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed > nowMs ? parsed : null;
  }

  const timeOfDay = extractTimeOfDay(text);
  const candidate = new Date(nowMs);

  // 3. Explicit month + day (e.g. "May 20", "on Jan 5 at 3pm", "20 May")
  const monthDayMatch = text.match(/\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|sept|october|oct|november|nov|december|dec)\s+(\d{1,2})\b/i);
  const dayMonthMatch = text.match(/\b(\d{1,2})\s+(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|sept|october|oct|november|nov|december|dec)\b/i);
  if (monthDayMatch || dayMonthMatch) {
    const monthName = (monthDayMatch ? monthDayMatch[1] : dayMonthMatch![2]).toLowerCase();
    const dayNum = Number(monthDayMatch ? monthDayMatch[2] : dayMonthMatch![1]);
    const monthIdx = MONTH_MAP[monthName];
    if (monthIdx !== undefined && dayNum >= 1 && dayNum <= 31) {
      candidate.setMonth(monthIdx, dayNum);
      candidate.setHours(timeOfDay?.hour ?? 9, timeOfDay?.minute ?? 0, 0, 0);
      if (candidate.getTime() <= nowMs) {
        candidate.setFullYear(candidate.getFullYear() + 1);
      }
      return candidate.getTime();
    }
  }

  // 4. Weekday references ("next Monday", "on Friday at 4pm")
  const weekdayMatch = text.match(/\b(next\s+)?(sunday|sun|monday|mon|tuesday|tues?|wednesday|wed|thursday|thurs?|friday|fri|saturday|sat)\b/i);
  if (weekdayMatch) {
    const isNext = Boolean(weekdayMatch[1]);
    const targetDay = WEEKDAY_MAP[weekdayMatch[2].toLowerCase()];
    if (targetDay !== undefined) {
      const currentDay = candidate.getDay();
      let delta = (targetDay - currentDay + 7) % 7;
      if (isNext && delta === 0) delta = 7;
      if (delta === 0 && !timeOfDay) delta = 7;
      candidate.setDate(candidate.getDate() + delta);
      candidate.setHours(timeOfDay?.hour ?? 9, timeOfDay?.minute ?? 0, 0, 0);
      if (candidate.getTime() <= nowMs) {
        candidate.setDate(candidate.getDate() + 7);
      }
      return candidate.getTime();
    }
  }

  // 5. "next week"
  if (/\bnext week\b/.test(text)) {
    candidate.setDate(candidate.getDate() + 7);
    candidate.setHours(timeOfDay?.hour ?? 9, timeOfDay?.minute ?? 0, 0, 0);
    return candidate.getTime();
  }

  // 6. "tomorrow" / "next day"
  if (/\btomorrow\b|\bnext day\b/.test(text)) {
    candidate.setDate(candidate.getDate() + 1);
    candidate.setHours(timeOfDay?.hour ?? 9, timeOfDay?.minute ?? 0, 0, 0);
    return candidate.getTime() > nowMs ? candidate.getTime() : null;
  }

  // 7. "today" or time-of-day only ("at 5:30pm", "tonight", "14:30")
  if (/\btoday\b/.test(text) || timeOfDay !== null) {
    if (!timeOfDay) return null;
    candidate.setHours(timeOfDay.hour, timeOfDay.minute, 0, 0);
    if (candidate.getTime() <= nowMs) {
      if (/\btoday\b/.test(text)) return null;
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate.getTime();
  }

  // 8. Fallback to Date.parse for any remaining valid date strings
  const fallbackParsed = Date.parse(raw);
  if (Number.isFinite(fallbackParsed) && fallbackParsed > nowMs) {
    return fallbackParsed;
  }

  return null;
}

/**
 * Computes the next occurrence timestamp for a recurring reminder or calendar event.
 */
export function computeNextRecurrenceTimestamp(timestamp: number, recurrence: RecurrenceRule): number | null {
  if (recurrence === 'none') return null;
  const next = new Date(timestamp);

  switch (recurrence) {
    case 'daily':
      next.setDate(next.getDate() + 1);
      return next.getTime();
    case 'weekdays': {
      do {
        next.setDate(next.getDate() + 1);
      } while (next.getDay() === 0 || next.getDay() === 6);
      return next.getTime();
    }
    case 'weekly':
      next.setDate(next.getDate() + 7);
      return next.getTime();
    case 'monthly':
      next.setMonth(next.getMonth() + 1);
      return next.getTime();
    default:
      return null;
  }
}

/**
 * Formats a timestamp into a concise human-readable label (e.g., "Today, 3:30 PM").
 */
export function formatScheduleLabel(timestamp: number, now = Date.now()): string {
  const target = new Date(timestamp);
  const current = new Date(now);
  const startOfToday = new Date(current.getFullYear(), current.getMonth(), current.getDate()).getTime();
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const dayDiff = Math.round((startOfTarget - startOfToday) / 86_400_000);

  const timeStr = target.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (dayDiff === 0) return `Today, ${timeStr}`;
  if (dayDiff === 1) return `Tomorrow, ${timeStr}`;
  if (dayDiff > 1 && dayDiff < 7) {
    const weekday = target.toLocaleDateString([], { weekday: 'short' });
    return `${weekday}, ${timeStr}`;
  }
  const dateStr = target.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${dateStr}, ${timeStr}`;
}
