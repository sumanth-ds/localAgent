import test, { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  computeNextRecurrenceTimestamp,
  parseCalendarTime,
  parseLeadTimeMinutes,
} from '../src/engine/skills/CalendarTime';
import { useRemindersStore } from '../src/state/useRemindersStore';
import { useCalendarStore } from '../src/state/useCalendarStore';
import { RemindersSkill } from '../src/engine/skills/RemindersSkill';
import { CalendarSkill } from '../src/engine/skills/CalendarSkill';
import { DeleteEventTool } from '../src/engine/tools/DeleteEventTool';
import { SkillRegistry } from '../src/engine/skills/SkillRegistry';

describe('CalendarTime & Natural-Language Parsing', () => {
  const fixedNow = new Date(2026, 4, 10, 10, 0, 0, 0); // Sunday, May 10, 2026 10:00 AM

  it('parses relative offsets like "in 45 minutes" and "in 2 hours"', () => {
    const m45 = parseCalendarTime('in 45 minutes', fixedNow);
    assert.equal(m45, fixedNow.getTime() + 45 * 60_000);

    const h2 = parseCalendarTime('in 2 hours', fixedNow);
    assert.equal(h2, fixedNow.getTime() + 2 * 3_600_000);
  });

  it('parses weekdays and 24-hour times', () => {
    const friday = parseCalendarTime('Friday at 14:30', fixedNow);
    assert.ok(friday !== null);
    const d = new Date(friday);
    assert.equal(d.getDay(), 5);
    assert.equal(d.getHours(), 14);
    assert.equal(d.getMinutes(), 30);
  });

  it('parses explicit month and day expressions', () => {
    const may20 = parseCalendarTime('May 20 at 9am', fixedNow);
    assert.ok(may20 !== null);
    const d = new Date(may20);
    assert.equal(d.getMonth(), 4);
    assert.equal(d.getDate(), 20);
    assert.equal(d.getHours(), 9);
  });

  it('parses lead-time phrases accurately', () => {
    assert.equal(parseLeadTimeMinutes('remind me 15 minutes before'), 15);
    assert.equal(parseLeadTimeMinutes('alert 2 hours in advance'), 120);
    assert.equal(parseLeadTimeMinutes('1 day prior'), 1440);
    assert.equal(parseLeadTimeMinutes('at 5pm'), 0);
  });

  it('computes weekday recurrence skipping Saturday and Sunday', () => {
    const friday = new Date(2026, 4, 8, 9, 0, 0, 0).getTime(); // Friday
    const next = computeNextRecurrenceTimestamp(friday, 'weekdays');
    assert.ok(next !== null);
    assert.equal(new Date(next).getDay(), 1); // Monday
  });
});

describe('useRemindersStore & RemindersSkill', () => {
  const confirmedContext = {
    sessionId: 'test-rem',
    timestamp: Date.now(),
    isConfirmedByUser: true,
  };

  beforeEach(() => {
    useRemindersStore.getState().clearAll();
  });

  it('creates recurring reminder with advance lead-time and spawns next occurrence on complete', () => {
    const store = useRemindersStore.getState();
    const futureTs = Date.now() + 3_600_000;
    const rem = store.addReminder('Take vitamins', 'in 1 hour', futureTs, {
      recurrence: 'daily',
      leadTimeMinutes: 15,
    });

    assert.equal(rem.recurrence, 'daily');
    assert.equal(rem.leadTimeMinutes, 15);

    const { completed, nextOccurrence } = store.completeReminder(rem.id);
    assert.equal(completed?.isCompleted, true);
    assert.ok(nextOccurrence);
    assert.equal(nextOccurrence.title, 'Take vitamins');
    assert.ok(nextOccurrence.timestamp > futureTs);
  });

  it('snoozes an existing reminder into the future', () => {
    const store = useRemindersStore.getState();
    const pastTs = Date.now() - 60_000;
    const rem = store.addReminder('Call Alex', '1m ago', pastTs);
    const ok = store.snoozeReminder(rem.id, 10);
    assert.equal(ok, true);

    const updated = useRemindersStore.getState().reminders.find((r) => r.id === rem.id);
    assert.ok(updated);
    assert.equal(updated.isSnoozed, true);
    assert.ok(updated.timestamp > Date.now());
  });

  it('RemindersSkill parses natural language and executes list/snooze/complete/cancel', async () => {
    const skill = new RemindersSkill();
    const intent = skill.parseIntent('Remind me to submit report tomorrow at 9am 15 minutes before');
    assert.ok(intent);
    assert.equal(intent.action, 'create');
    assert.equal(intent.params.leadTimeMinutes, 15);

    const created = await skill.execute(
      'create',
      { title: 'Submit report', dueTime: 'in 2 hours', leadTimeMinutes: 15, recurrence: 'weekly' },
      confirmedContext
    );
    assert.equal(created.success, true);

    const listed = await skill.execute('list', {}, confirmedContext);
    assert.equal(listed.success, true);
    assert.equal(listed.data.length, 1);

    const completed = await skill.execute('complete', { id: created.data.id }, confirmedContext);
    assert.equal(completed.success, true);
    assert.ok(completed.data.nextOccurrence);
  });
});

describe('useCalendarStore, CalendarSkill & DeleteEventTool', () => {
  const confirmedContext = {
    sessionId: 'test-cal',
    timestamp: Date.now(),
    isConfirmedByUser: true,
  };

  beforeEach(() => {
    useCalendarStore.getState().clearAll();
  });

  it('expands recurring calendar events across a date range', () => {
    const store = useCalendarStore.getState();
    const start = new Date(2026, 4, 11, 10, 0, 0, 0).getTime();
    store.addEvent({
      title: 'Daily Standup',
      startTime: start,
      endTime: start + 30 * 60_000,
      recurrence: 'daily',
      leadTimeMinutes: 10,
    });

    const rangeEnd = start + 3 * 86_400_000;
    const expanded = store.getEventsForRange(start, rangeEnd);
    assert.equal(expanded.length, 4);
  });

  it('CalendarSkill creates, lists, updates, and cancels local events', async () => {
    const skill = new CalendarSkill();
    const createRes = await skill.execute(
      'create',
      {
        title: 'Design Sync',
        time: 'tomorrow at 2pm',
        durationMinutes: 45,
        location: 'Room 4B',
        leadTimeMinutes: 15,
        openNativeCalendar: false,
      },
      confirmedContext
    );
    assert.equal(createRes.success, true);
    assert.equal(createRes.data.status, 'prepared');

    const listRes = await skill.execute('list', { range: 'upcoming' }, confirmedContext);
    assert.equal(listRes.success, true);
    assert.equal(listRes.data.length, 1);

    const updateRes = await skill.execute(
      'update',
      { eventId: createRes.data.id, title: 'Design Sync v2', location: 'Room 5A' },
      confirmedContext
    );
    assert.equal(updateRes.success, true);
    assert.equal(updateRes.data.title, 'Design Sync v2');

    const cancelRes = await skill.execute('cancel', { eventId: createRes.data.id }, confirmedContext);
    assert.equal(cancelRes.success, true);
    assert.equal(useCalendarStore.getState().events.length, 0);
  });

  it('DeleteEventTool enforces Tier 3 confirmation and deletes local events', async () => {
    const store = useCalendarStore.getState();
    const ev = store.addEvent({
      title: 'Dentist',
      startTime: Date.now() + 86_400_000,
    });

    await assert.rejects(
      async () =>
        DeleteEventTool.execute(
          { eventId: ev.id },
          { sessionId: 's', timestamp: Date.now(), isConfirmedByUser: false }
        ),
      /Tier 3 execution requires interactive user confirmation/
    );

    const deleted = await DeleteEventTool.execute({ eventId: ev.id }, confirmedContext);
    assert.equal(deleted.status, 'success');
    assert.equal(useCalendarStore.getState().events.length, 0);
  });

  it('SkillRegistry classifies reminder and calendar intents accurately', () => {
    const registry = SkillRegistry.getInstance();
    const remIntent = registry.classifyIntent('Remind me to stretch in 30 minutes');
    assert.equal(remIntent?.skillId, 'reminders');
    assert.equal(remIntent?.action, 'create');

    const calIntent = registry.classifyIntent('Show my calendar for today');
    assert.equal(calIntent?.skillId, 'calendar');
    assert.equal(calIntent?.action, 'list');
  });
});
