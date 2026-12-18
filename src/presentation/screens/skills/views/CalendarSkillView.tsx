import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  ScrollView,
  Linking,
  Platform,
} from 'react-native';
import { useTheme, DesignTokens } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon } from '../../../components/AppIcon';
import { useCalendarStore } from '../../../../state/useCalendarStore';
import { useRemindersStore } from '../../../../state/useRemindersStore';
import {
  formatScheduleLabel,
  parseCalendarTime,
} from '../../../../engine/skills/CalendarTime';
import {
  cancelReminderNotifications,
  scheduleReminderNotifications,
} from '../../../../engine/skills/ReminderScheduler';
import {
  LEAD_TIME_OPTIONS,
  RECURRENCE_OPTIONS,
  type CalendarEventItem,
  type RecurrenceRule,
} from '../../../../types/calendar';
import {
  filterFestivals,
  formatIsoDate,
  generateFestivalsForMonthWithAI,
  type IndianFestival,
  type IndianFestivalCategory,
} from '../../../../engine/skills/indianFestivals';
import { Logger } from '../../../../engine/diagnostics/Logger';

interface CalendarSkillViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

interface AgendaRow {
  id: string;
  kind: 'event' | 'reminder';
  title: string;
  startTime: number;
  endTime?: number;
  location?: string;
  recurrence: RecurrenceRule;
  leadTimeMinutes: number;
  rawEvent?: CalendarEventItem;
}

const DURATION_OPTIONS = [
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '2h', minutes: 120 },
];

export const CalendarSkillView: React.FC<CalendarSkillViewProps> = ({ onBack, onOpenDetails }) => {
  const theme = useTheme();
  const events = useCalendarStore((s) => s.events);
  const reminders = useRemindersStore((s) => s.reminders);

  const [calendarMode, setCalendarMode] = useState<'month' | 'agenda' | 'festivals'>('month');
  const nowDate = useMemo(() => new Date(), []);
  const [monthCursor, setMonthCursor] = useState(() => ({
    year: nowDate.getFullYear(),
    month: nowDate.getMonth(),
  }));
  const [selectedDate, setSelectedDate] = useState(() => ({
    year: nowDate.getFullYear(),
    month: nowDate.getMonth(),
    day: nowDate.getDate(),
  }));
  const [festivalQuery, setFestivalQuery] = useState('');
  const [festivalCategory, setFestivalCategory] = useState<IndianFestivalCategory | 'all'>('all');
  const [festivalFeedback, setFestivalFeedback] = useState<string | null>(null);
  const [monthFestivals, setMonthFestivals] = useState<IndianFestival[]>([]);
  const [festivalsLoading, setFestivalsLoading] = useState(false);
  const [festivalNotice, setFestivalNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setFestivalsLoading(true);
      const res = await generateFestivalsForMonthWithAI(monthCursor.year, monthCursor.month);
      if (!active) return;
      setMonthFestivals(res.festivals);
      setFestivalNotice(res.error ?? null);
      setFestivalsLoading(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, [monthCursor.month, monthCursor.year]);

  const [selectedDayOffset, setSelectedDayOffset] = useState<number | 'all'>('all');
  const [showComposer, setShowComposer] = useState(false);
  const [title, setTitle] = useState('');
  const [timeInput, setTimeInput] = useState('tomorrow at 10am');
  const [location, setLocation] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [leadTimeMinutes, setLeadTimeMinutes] = useState(15);
  const [recurrence, setRecurrence] = useState<RecurrenceRule>('none');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void useCalendarStore.getState().hydrate();
    void useRemindersStore.getState().hydrate();
  }, []);

  const weekDays = useMemo(() => {
    const base = new Date();
    base.setHours(0, 0, 0, 0);
    return Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(base.getTime() + idx * 86_400_000);
      return {
        offset: idx,
        dayLabel: idx === 0 ? 'Today' : d.toLocaleDateString([], { weekday: 'short' }),
        dateNum: d.getDate(),
        startMs: d.getTime(),
        endMs: d.getTime() + 86_400_000 - 1,
      };
    });
  }, []);

  const agendaRows = useMemo<AgendaRow[]>(() => {
    const now = Date.now();
    const baseToday = new Date(now);
    baseToday.setHours(0, 0, 0, 0);

    const startMs =
      selectedDayOffset === 'all'
        ? baseToday.getTime()
        : baseToday.getTime() + selectedDayOffset * 86_400_000;
    const endMs =
      selectedDayOffset === 'all'
        ? baseToday.getTime() + 30 * 86_400_000 - 1
        : startMs + 86_400_000 - 1;

    const calEvents = useCalendarStore.getState().getEventsForRange(startMs, endMs);
    const rows: AgendaRow[] = calEvents.map((ev) => ({
      id: `${ev.id}-${ev.startTime}`,
      kind: 'event',
      title: ev.title,
      startTime: ev.startTime,
      endTime: ev.endTime,
      location: ev.location,
      recurrence: ev.recurrence,
      leadTimeMinutes: ev.leadTimeMinutes,
      rawEvent: ev,
    }));

    for (const rem of reminders) {
      if (rem.isCompleted) continue;
      if (rem.timestamp >= startMs && rem.timestamp <= endMs) {
        rows.push({
          id: rem.id,
          kind: 'reminder',
          title: rem.title,
          startTime: rem.timestamp,
          recurrence: rem.recurrence ?? 'none',
          leadTimeMinutes: rem.leadTimeMinutes ?? 0,
        });
      }
    }

    return rows.sort((a, b) => a.startTime - b.startTime);
  }, [events, reminders, selectedDayOffset]);

  const handleCreateEvent = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const startTime = parseCalendarTime(timeInput);
    if (startTime === null) {
      setErrorMsg('Enter a future date/time like "tomorrow at 3pm" or "Friday at 14:30".');
      return;
    }

    setErrorMsg(null);
    triggerHaptic('medium');
    const store = useCalendarStore.getState();
    const created = store.addEvent({
      title: cleanTitle,
      startTime,
      endTime: startTime + durationMinutes * 60_000,
      location: location.trim() || undefined,
      recurrence,
      leadTimeMinutes,
    });

    try {
      const { notificationId, advanceNotificationId } = await scheduleReminderNotifications(
        cleanTitle,
        startTime,
        created.id,
        leadTimeMinutes,
        'calendar'
      );
      store.setNotificationIds(created.id, notificationId, advanceNotificationId);
    } catch (e) {
      Logger.debug('CalendarSkillView', 'Notification scheduling skipped', {
        error: e instanceof Error ? e.message : String(e),
      });
    }

    setTitle('');
    setLocation('');
    setShowComposer(false);
  };

  const handleDeleteEvent = async (ev: CalendarEventItem) => {
    triggerHaptic('medium');
    await cancelReminderNotifications(ev.notificationId, ev.advanceNotificationId).catch(() => undefined);
    useCalendarStore.getState().deleteEvent(ev.id);
  };

  const handleOpenDeviceCalendar = async (timestamp: number) => {
    triggerHaptic('light');
    try {
      await Linking.openURL(`content://com.android.calendar/time/${timestamp}`);
    } catch (e) {
      Logger.debug('CalendarSkillView', 'Unable to open device calendar', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  };

  const selectedDateIso = formatIsoDate(selectedDate.year, selectedDate.month, selectedDate.day);
  const selectedDayFestivals = useMemo(
    () => monthFestivals.filter((f) => f.date === selectedDateIso),
    [monthFestivals, selectedDateIso]
  );
  const selectedDayEvents = useMemo(() => {
    const dayStart = new Date(selectedDate.year, selectedDate.month, selectedDate.day, 0, 0, 0, 0).getTime();
    const dayEnd = dayStart + 86_400_000 - 1;
    return events.filter((e) => e.startTime >= dayStart && e.startTime <= dayEnd);
  }, [events, selectedDate.day, selectedDate.month, selectedDate.year]);

  const filteredFestivals = useMemo(
    () => filterFestivals(monthFestivals, festivalQuery, festivalCategory),
    [festivalCategory, festivalQuery, monthFestivals]
  );

  const monthGridCells = useMemo(() => {
    const firstDayOfWeek = new Date(monthCursor.year, monthCursor.month, 1).getDay();
    const daysInMonth = new Date(monthCursor.year, monthCursor.month + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        iso: formatIsoDate(monthCursor.year, monthCursor.month, d),
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, iso: null });
    }
    return cells;
  }, [monthCursor.month, monthCursor.year]);

  const handleStepMonth = (delta: number) => {
    triggerHaptic('selection');
    setMonthCursor((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const handleAddFestivalReminder = async (festival: IndianFestival) => {
    triggerHaptic('medium');
    const [y, m, d] = festival.date.split('-').map((n) => Number(n));
    const dueMs = new Date(y, m - 1, d, 9, 0, 0, 0).getTime();
    const created = useRemindersStore
      .getState()
      .addReminder(`${festival.name} (${festival.region})`, formatScheduleLabel(dueMs), dueMs, {
        recurrence: 'none',
        leadTimeMinutes: 0,
      });
    if (dueMs > Date.now()) {
      const scheduled = await scheduleReminderNotifications(
        festival.name,
        dueMs,
        created.id,
        0,
        'reminder'
      ).catch(() => undefined);
      if (scheduled) {
        useRemindersStore
          .getState()
          .setNotificationIds(created.id, scheduled.notificationId, scheduled.advanceNotificationId);
      }
    }
    setFestivalFeedback(`Added reminder for ${festival.name}`);
  };

  const monthTitle = new Date(monthCursor.year, monthCursor.month, 1).toLocaleDateString([], {
    month: 'long',
    year: 'numeric',
  });

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            triggerHaptic('light');
            onBack();
          }}
          style={styles.headerBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel="Back to skills"
        >
          <AppIcon name="arrow-left" size={22} color={theme.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Calendar & Agenda</Text>
          <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>
            {events.length} event{events.length === 1 ? '' : 's'} scheduled
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => {
            triggerHaptic('selection');
            setShowComposer((prev) => !prev);
          }}
          style={[styles.addHeaderBtn, { backgroundColor: theme.accentPrimary }]}
          accessibilityRole="button"
          accessibilityLabel={showComposer ? 'Close event form' : 'New calendar event'}
        >
          <AppIcon name={showComposer ? 'x' : 'plus'} size={18} color={theme.primaryActionText} />
        </TouchableOpacity>
        {onOpenDetails && (
          <TouchableOpacity
            onPress={() => {
              triggerHaptic('selection');
              onOpenDetails();
            }}
            style={styles.headerBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Skill information"
          >
            <AppIcon name="info" size={20} color={theme.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Mode Switcher: Month / Agenda / Indian Festivals */}
      <View style={[styles.modeBar, { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorder }]}>
        {(
          [
            { key: 'month', label: 'Month' },
            { key: 'agenda', label: 'Agenda' },
            { key: 'festivals', label: 'Indian Festivals' },
          ] as const
        ).map((tab) => {
          const active = calendarMode === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => {
                triggerHaptic('selection');
                setCalendarMode(tab.key);
              }}
              style={[
                styles.modeTab,
                active && { backgroundColor: theme.accentPrimary },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${tab.label} view`}
              accessibilityState={{ selected: active }}
            >
              <Text
                style={[
                  styles.modeTabText,
                  { color: active ? theme.primaryActionText : theme.textSecondary },
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {calendarMode === 'month' && (
        <ScrollView contentContainerStyle={styles.monthScrollContent} showsVerticalScrollIndicator={false}>
          <View style={[styles.monthCard, { backgroundColor: theme.glassTintElevated, borderColor: theme.glassBorderStrong }]}>
            <View style={styles.monthHeaderRow}>
              <TouchableOpacity
                onPress={() => handleStepMonth(-1)}
                style={[styles.monthNavBtn, { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorder }]}
                accessibilityRole="button"
                accessibilityLabel="Previous month"
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <AppIcon name="arrow-left" size={16} color={theme.textPrimary} />
              </TouchableOpacity>
              <Text style={[styles.monthTitleText, { color: theme.textPrimary }]}>{monthTitle}</Text>
              <TouchableOpacity
                onPress={() => handleStepMonth(1)}
                style={[styles.monthNavBtn, { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorder }]}
                accessibilityRole="button"
                accessibilityLabel="Next month"
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <AppIcon name="chevron-right" size={18} color={theme.textPrimary} />
              </TouchableOpacity>
            </View>

            <View style={styles.weekdayRow}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((wd) => (
                <Text key={wd} style={[styles.weekdayLabel, { color: theme.textMuted }]}>
                  {wd}
                </Text>
              ))}
            </View>

            <View style={styles.gridWrap}>
              {monthGridCells.map((cell, idx) => {
                if (!cell.day || !cell.iso) {
                  return <View key={`empty-${idx}`} style={styles.gridCell} />;
                }
                const isToday =
                  cell.day === nowDate.getDate() &&
                  monthCursor.month === nowDate.getMonth() &&
                  monthCursor.year === nowDate.getFullYear();
                const isSelected = cell.iso === selectedDateIso;
                const hasFest = monthFestivals.some((f) => f.date === cell.iso);
                const cellStart = new Date(monthCursor.year, monthCursor.month, cell.day, 0, 0, 0, 0).getTime();
                const cellEnd = cellStart + 86_400_000 - 1;
                const hasEv = events.some((e) => e.startTime >= cellStart && e.startTime <= cellEnd);

                return (
                  <TouchableOpacity
                    key={cell.iso}
                    onPress={() => {
                      triggerHaptic('selection');
                      setSelectedDate({
                        year: monthCursor.year,
                        month: monthCursor.month,
                        day: cell.day!,
                      });
                    }}
                    style={[
                      styles.gridCell,
                      isToday && !isSelected && { borderColor: theme.accentPrimary, borderWidth: 1 },
                      isSelected && { backgroundColor: theme.accentPrimary },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${cell.iso}`}
                  >
                    <Text
                      style={[
                        styles.gridDayNum,
                        { color: isSelected ? theme.primaryActionText : theme.textPrimary },
                      ]}
                    >
                      {cell.day}
                    </Text>
                    <View style={styles.dotRow}>
                      {hasEv && (
                        <View
                          style={[
                            styles.cellDot,
                            { backgroundColor: isSelected ? theme.primaryActionText : theme.accentPrimary },
                          ]}
                        />
                      )}
                      {hasFest && (
                        <View
                          style={[
                            styles.cellDot,
                            { backgroundColor: isSelected ? theme.primaryActionText : theme.accentWarning },
                          ]}
                        />
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={[styles.selectedDayPanel, { backgroundColor: theme.glassTint, borderColor: theme.glassBorderStrong }]}>
            <View style={styles.selectedDayHeader}>
              <Text style={[styles.selectedDayTitle, { color: theme.textPrimary }]}>
                {new Date(selectedDate.year, selectedDate.month, selectedDate.day).toLocaleDateString([], {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                })}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  triggerHaptic('selection');
                  setTimeInput(`${selectedDateIso} 10:00`);
                  setShowComposer(true);
                  setCalendarMode('agenda');
                }}
                style={[styles.miniAddBtn, { backgroundColor: theme.accentSoft }]}
                accessibilityRole="button"
                accessibilityLabel="Add event on selected date"
              >
                <AppIcon name="plus" size={14} color={theme.accentPrimary} />
                <Text style={[styles.miniAddText, { color: theme.accentPrimary }]}>New Event</Text>
              </TouchableOpacity>
            </View>

            {selectedDayFestivals.map((fest) => (
              <View
                key={fest.id}
                style={[styles.festivalInlineRow, { backgroundColor: theme.warningSoft, borderColor: theme.accentWarning }]}
              >
                <View style={styles.festivalInlineInfo}>
                  <Text style={[styles.festivalInlineTitle, { color: theme.textPrimary }]}>{fest.name}</Text>
                  <Text style={[styles.festivalInlineMeta, { color: theme.textSecondary }]}>
                    {fest.region} · {fest.description}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => void handleAddFestivalReminder(fest)}
                  style={[styles.remindChip, { backgroundColor: theme.accentPrimary }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Remind me about ${fest.name}`}
                >
                  <Text style={[styles.remindChipText, { color: theme.primaryActionText }]}>Remind</Text>
                </TouchableOpacity>
              </View>
            ))}

            {selectedDayEvents.length > 0 ? (
              selectedDayEvents.map((ev) => (
                <View key={ev.id} style={[styles.inlineEventRow, { borderColor: theme.border }]}>
                  <Text style={[styles.inlineEventTitle, { color: theme.textPrimary }]}>{ev.title}</Text>
                  <Text style={[styles.inlineEventTime, { color: theme.accentSecondary }]}>
                    {formatScheduleLabel(ev.startTime)}
                  </Text>
                </View>
              ))
            ) : selectedDayFestivals.length === 0 ? (
              <Text style={[styles.emptyInlineText, { color: theme.textSecondary }]}>
                No events or festivals on this date.
              </Text>
            ) : null}
          </View>
        </ScrollView>
      )}

      {calendarMode === 'festivals' && (
        <View style={styles.festivalsContainer}>
          <View style={[styles.festSearchBox, { backgroundColor: theme.glassTintSecondary, borderColor: theme.glassBorderStrong }]}>
            <AppIcon name="search" size={16} color={theme.textMuted} />
            <TextInput
              value={festivalQuery}
              onChangeText={setFestivalQuery}
              placeholder="Search Indian festivals or regions..."
              placeholderTextColor={theme.textMuted}
              style={[styles.festSearchInput, { color: theme.textPrimary }]}
            />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.festFilterRow} contentContainerStyle={styles.festFilterContent}>
            {(['all', 'national', 'festival', 'observance'] as const).map((cat) => {
              const active = festivalCategory === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  onPress={() => {
                    triggerHaptic('selection');
                    setFestivalCategory(cat);
                  }}
                  style={[
                    styles.festFilterChip,
                    {
                      backgroundColor: active ? theme.activeTabBg : theme.chipBg,
                      borderColor: active ? theme.accentPrimary : theme.chipBorder,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Filter ${cat} festivals`}
                >
                  <Text style={[styles.festFilterText, { color: active ? theme.accentPrimary : theme.textSecondary }]}>
                    {cat === 'all' ? 'All' : cat.charAt(0).toUpperCase() + cat.slice(1)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {festivalFeedback && (
            <Text style={[styles.festFeedbackText, { color: theme.accentSecondary }]}>{festivalFeedback}</Text>
          )}
          {festivalNotice && (
            <Text style={[styles.festFeedbackText, { color: theme.textSecondary }]}>
              {festivalsLoading ? 'Loading festivals from AI model...' : festivalNotice}
            </Text>
          )}

          <FlatList
            data={filteredFestivals}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.festListContent}
            renderItem={({ item }) => (
              <View style={[styles.festCard, { backgroundColor: theme.glassTint, borderColor: theme.glassBorderStrong }]}>
                <View style={styles.festCardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.festCardTitle, { color: theme.textPrimary }]}>{item.name}</Text>
                    <Text style={[styles.festCardMeta, { color: theme.accentWarning }]}>
                      {item.date} · {item.region}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => void handleAddFestivalReminder(item)}
                    style={[styles.remindChip, { backgroundColor: theme.accentPrimary }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Add reminder for ${item.name}`}
                  >
                    <Text style={[styles.remindChipText, { color: theme.primaryActionText }]}>Remind</Text>
                  </TouchableOpacity>
                </View>
                <Text style={[styles.festCardDesc, { color: theme.textSecondary }]}>{item.description}</Text>
              </View>
            )}
          />
        </View>
      )}

      {calendarMode === 'agenda' && (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.weekStripScroll}
        contentContainerStyle={styles.weekStripContent}
      >
        <TouchableOpacity
          onPress={() => {
            triggerHaptic('selection');
            setSelectedDayOffset('all');
          }}
          style={[
            styles.dayPill,
            {
              backgroundColor: selectedDayOffset === 'all' ? theme.activeTabBg : theme.card,
              borderColor: selectedDayOffset === 'all' ? theme.accentPrimary : theme.cardBorder,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Show all upcoming events"
        >
          <Text
            style={[
              styles.dayName,
              { color: selectedDayOffset === 'all' ? theme.accentPrimary : theme.textSecondary },
            ]}
          >
            30d
          </Text>
          <Text
            style={[
              styles.dayNum,
              { color: selectedDayOffset === 'all' ? theme.accentPrimary : theme.textPrimary },
            ]}
          >
            All
          </Text>
        </TouchableOpacity>

        {weekDays.map((day) => {
          const isSelected = selectedDayOffset === day.offset;
          const hasItems =
            useCalendarStore.getState().getEventsForRange(day.startMs, day.endMs).length > 0;
          return (
            <TouchableOpacity
              key={day.offset}
              onPress={() => {
                triggerHaptic('selection');
                setSelectedDayOffset(day.offset);
              }}
              style={[
                styles.dayPill,
                {
                  backgroundColor: isSelected ? theme.activeTabBg : theme.card,
                  borderColor: isSelected ? theme.accentPrimary : theme.cardBorder,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Filter ${day.dayLabel} ${day.dateNum}`}
            >
              <Text
                style={[
                  styles.dayName,
                  { color: isSelected ? theme.accentPrimary : theme.textSecondary },
                ]}
              >
                {day.dayLabel}
              </Text>
              <Text
                style={[
                  styles.dayNum,
                  { color: isSelected ? theme.accentPrimary : theme.textPrimary },
                ]}
              >
                {day.dateNum}
              </Text>
              {hasItems && (
                <View style={[styles.dot, { backgroundColor: theme.accentSecondary }]} />
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <FlatList
        data={agendaRows}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          showComposer ? (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.card, borderColor: theme.cardBorder },
              ]}
            >
              <Text style={[styles.cardHeading, { color: theme.textPrimary }]}>New Event</Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                  },
                ]}
                placeholder="Event title (e.g. Architecture Review)"
                placeholderTextColor={theme.textMuted}
                value={title}
                onChangeText={setTitle}
              />
              <TextInput
                style={[
                  styles.input,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                  },
                ]}
                placeholder="When (e.g. 'tomorrow at 3pm', 'Friday 14:30')"
                placeholderTextColor={theme.textMuted}
                value={timeInput}
                onChangeText={(val) => {
                  setTimeInput(val);
                  setErrorMsg(null);
                }}
              />
              <TextInput
                style={[
                  styles.input,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                  },
                ]}
                placeholder="Location (optional)"
                placeholderTextColor={theme.textMuted}
                value={location}
                onChangeText={setLocation}
              />

              <Text style={[styles.subLabel, { color: theme.textSecondary }]}>Duration:</Text>
              <View style={styles.chipRow}>
                {DURATION_OPTIONS.map((opt) => {
                  const isSelected = durationMinutes === opt.minutes;
                  return (
                    <TouchableOpacity
                      key={opt.minutes}
                      onPress={() => {
                        triggerHaptic('selection');
                        setDurationMinutes(opt.minutes);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: isSelected ? theme.activeTabBg : theme.chipBg,
                          borderColor: isSelected ? theme.accentPrimary : theme.chipBorder,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Duration ${opt.label}`}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: isSelected ? theme.accentPrimary : theme.textSecondary },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.subLabel, { color: theme.textSecondary }]}>Advance Alert:</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {LEAD_TIME_OPTIONS.map((opt) => {
                  const isSelected = leadTimeMinutes === opt.minutes;
                  return (
                    <TouchableOpacity
                      key={opt.minutes}
                      onPress={() => {
                        triggerHaptic('selection');
                        setLeadTimeMinutes(opt.minutes);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: isSelected ? theme.activeTabBg : theme.chipBg,
                          borderColor: isSelected ? theme.accentPrimary : theme.chipBorder,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Duration ${opt.label}`}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: isSelected ? theme.accentPrimary : theme.textSecondary },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={[styles.subLabel, { color: theme.textSecondary }]}>Repeat:</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {RECURRENCE_OPTIONS.map((opt) => {
                  const isSelected = recurrence === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      onPress={() => {
                        triggerHaptic('selection');
                        setRecurrence(opt.value);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: isSelected ? theme.activeTabBg : theme.chipBg,
                          borderColor: isSelected ? theme.accentPrimary : theme.chipBorder,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Duration ${opt.label}`}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: isSelected ? theme.accentPrimary : theme.textSecondary },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {errorMsg && (
                <Text style={[styles.errorText, { color: theme.accentDanger }]}>{errorMsg}</Text>
              )}

              <TouchableOpacity
                onPress={() => void handleCreateEvent()}
                disabled={!title.trim()}
                style={[
                  styles.primaryBtn,
                  { backgroundColor: title.trim() ? theme.accentPrimary : theme.chipBg },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Save calendar event"
              >
                <AppIcon
                  name="calendar"
                  size={16}
                  color={title.trim() ? theme.primaryActionText : theme.textMuted}
                />
                <Text
                  style={[
                    styles.primaryBtnText,
                    { color: title.trim() ? theme.primaryActionText : theme.textMuted },
                  ]}
                >
                  Save Event
                </Text>
              </TouchableOpacity>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => (
          <View
            style={[
              styles.card,
              styles.agendaCard,
              { backgroundColor: theme.card, borderColor: theme.cardBorder },
            ]}
          >
            <View style={styles.agendaLeft}>
              <View
                style={[
                  styles.kindBar,
                  {
                    backgroundColor:
                      item.kind === 'event' ? theme.accentPrimary : theme.accentSecondary,
                  },
                ]}
              />
            </View>
            <View style={styles.agendaBody}>
              <View style={styles.itemHeader}>
                <Text style={[styles.itemTitle, { color: theme.textPrimary }]} numberOfLines={2}>
                  {item.title}
                </Text>
                {item.rawEvent && (
                  <TouchableOpacity
                    onPress={() => void handleDeleteEvent(item.rawEvent!)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel="Delete calendar event"
                  >
                    <AppIcon name="trash-2" size={16} color={theme.accentDanger} />
                  </TouchableOpacity>
                )}
              </View>
              <Text style={[styles.timeText, { color: theme.accentSecondary }]}>
                {formatScheduleLabel(item.startTime)}
                {item.endTime
                  ? ` – ${new Date(item.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                  : ''}
              </Text>
              {item.location ? (
                <Text style={[styles.locationText, { color: theme.textSecondary }]}>
                  {item.location}
                </Text>
              ) : null}
              <View style={styles.badgeRow}>
                <View style={[styles.metaPill, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}>
                  <Text style={[styles.metaPillText, { color: theme.textSecondary }]}>
                    {item.kind === 'event' ? 'Event' : 'Reminder'}
                  </Text>
                </View>
                {item.recurrence !== 'none' && (
                  <View style={[styles.metaPill, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}>
                    <Text style={[styles.metaPillText, { color: theme.accentPrimary }]}>
                      {item.recurrence}
                    </Text>
                  </View>
                )}
                {item.leadTimeMinutes > 0 && (
                  <View style={[styles.metaPill, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}>
                    <Text style={[styles.metaPillText, { color: theme.textSecondary }]}>
                      -{item.leadTimeMinutes}m alert
                    </Text>
                  </View>
                )}
                {item.kind === 'event' && (
                  <TouchableOpacity
                    onPress={() => void handleOpenDeviceCalendar(item.startTime)}
                    style={[styles.metaPill, { backgroundColor: theme.activeTabBg, borderColor: theme.accentPrimary }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${item.title} in device calendar`}
                  >
                    <Text style={[styles.metaPillText, { color: theme.accentPrimary }]}>
                      Device Cal
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <AppIcon name="calendar" size={36} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No events or reminders for this period.
            </Text>
          </View>
        }
      />
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: DesignTokens.spacing.md,
    paddingBottom: DesignTokens.spacing.sm,
    gap: DesignTokens.spacing.sm,
  },
  headerBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addHeaderBtn: {
    width: 34,
    height: 34,
    borderRadius: DesignTokens.borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: { flex: 1 },
  headerTitle: { fontSize: 20, fontWeight: '700' },
  headerSubtitle: { fontSize: 12, marginTop: 2 },
  weekStripScroll: {
    maxHeight: 74,
    marginBottom: DesignTokens.spacing.sm,
  },
  weekStripContent: {
    paddingHorizontal: DesignTokens.spacing.lg,
    gap: 8,
    alignItems: 'center',
  },
  dayPill: {
    width: 54,
    height: 62,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  dayName: { fontSize: 11, fontWeight: '600' },
  dayNum: { fontSize: 15, fontWeight: '700' },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 2 },
  listContent: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingBottom: 32,
  },
  card: {
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    padding: DesignTokens.spacing.md,
    marginBottom: DesignTokens.spacing.md,
  },
  agendaCard: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: DesignTokens.spacing.sm,
  },
  agendaLeft: {
    paddingTop: 2,
  },
  kindBar: {
    width: 4,
    flex: 1,
    borderRadius: 2,
  },
  agendaBody: { flex: 1 },
  cardHeading: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: DesignTokens.spacing.sm,
  },
  input: {
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: Platform.OS === 'ios' ? 11 : 9,
    fontSize: 14,
    marginBottom: DesignTokens.spacing.sm,
  },
  subLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 2,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: DesignTokens.spacing.sm,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
  },
  chipText: { fontSize: 12, fontWeight: '600' },
  errorText: { fontSize: 12, marginBottom: 8 },
  primaryBtn: {
    borderRadius: DesignTokens.borderRadius.md,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  primaryBtnText: { fontSize: 14, fontWeight: '700' },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  itemTitle: { flex: 1, fontSize: 15, fontWeight: '600' },
  timeText: { fontSize: 12, fontWeight: '600', marginTop: 4 },
  locationText: { fontSize: 12, marginTop: 2 },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  metaPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
  },
  metaPillText: { fontSize: 11, fontWeight: '600' },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 10,
  },
  emptyText: { fontSize: 14 },
  modeBar: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 4,
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    minHeight: 38,
    borderRadius: DesignTokens.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeTabText: { fontSize: 13, fontWeight: '600' },
  monthScrollContent: { paddingHorizontal: 16, paddingBottom: 32, gap: 12 },
  monthCard: { borderRadius: 18, borderWidth: 1, padding: 12 },
  monthHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  monthNavBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitleText: { fontSize: 16, fontWeight: '700' },
  weekdayRow: { flexDirection: 'row', marginBottom: 6 },
  weekdayLabel: { flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '600' },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  gridCell: {
    width: '14.285%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  gridDayNum: { fontSize: 13, fontWeight: '600' },
  dotRow: { flexDirection: 'row', gap: 3, marginTop: 2, height: 5 },
  cellDot: { width: 5, height: 5, borderRadius: 2.5 },
  selectedDayPanel: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  selectedDayHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectedDayTitle: { fontSize: 15, fontWeight: '700' },
  miniAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: DesignTokens.borderRadius.full,
  },
  miniAddText: { fontSize: 12, fontWeight: '700' },
  festivalInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  festivalInlineInfo: { flex: 1 },
  festivalInlineTitle: { fontSize: 14, fontWeight: '700' },
  festivalInlineMeta: { fontSize: 12, marginTop: 2 },
  remindChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: DesignTokens.borderRadius.full,
    minHeight: 32,
    justifyContent: 'center',
  },
  remindChipText: { fontSize: 12, fontWeight: '700' },
  inlineEventRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  inlineEventTitle: { fontSize: 14, fontWeight: '600', flex: 1 },
  inlineEventTime: { fontSize: 12, fontWeight: '600' },
  emptyInlineText: { fontSize: 13 },
  festivalsContainer: { flex: 1 },
  festSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    height: 44,
    gap: 8,
  },
  festSearchInput: { flex: 1, fontSize: 14 },
  festFilterRow: { maxHeight: 46, marginTop: 10 },
  festFilterContent: { paddingHorizontal: 16, gap: 8 },
  festFilterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
    justifyContent: 'center',
  },
  festFilterText: { fontSize: 12, fontWeight: '600' },
  festFeedbackText: { fontSize: 12, fontWeight: '600', marginHorizontal: 16, marginTop: 6 },
  festListContent: { padding: 16, gap: 10, paddingBottom: 32 },
  festCard: { borderRadius: 14, borderWidth: 1, padding: 12, gap: 6 },
  festCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  festCardTitle: { fontSize: 15, fontWeight: '700' },
  festCardMeta: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  festCardDesc: { fontSize: 13 },
});
