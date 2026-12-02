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
});
