export function parseCalendarTime(value: string, now = new Date()): number | null {
  const parsed = Date.parse(value);
  if (Number.isFinite(parsed)) return parsed > now.getTime() ? parsed : null;

  const dayMatch = value.match(/\b(today|tomorrow)\b/i);
  const timeMatch = value.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (!dayMatch || !timeMatch) return null;

  let hour = Number(timeMatch[1]) % 12;
  if (timeMatch[3].toLowerCase() === 'pm') hour += 12;
  const minute = Number(timeMatch[2] || 0);
  const date = new Date(now);
  if (dayMatch[1].toLowerCase() === 'tomorrow') date.setDate(date.getDate() + 1);
  date.setHours(hour, minute, 0, 0);
  if (date.getTime() <= now.getTime()) return null;
  return date.getTime();
}
