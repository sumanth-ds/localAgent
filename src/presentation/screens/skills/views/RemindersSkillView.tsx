import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  ScrollView,
  Platform,
} from 'react-native';
import { useTheme, DesignTokens } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon } from '../../../components/AppIcon';
import { useRemindersStore } from '../../../../state/useRemindersStore';
import {
  cancelReminderNotifications,
  parseReminderTimestamp,
  scheduleReminderNotifications,
} from '../../../../engine/skills/ReminderScheduler';
import { formatScheduleLabel } from '../../../../engine/skills/CalendarTime';
import {
  LEAD_TIME_OPTIONS,
  RECURRENCE_OPTIONS,
  type RecurrenceRule,
} from '../../../../types/calendar';
import type { ReminderItem } from '../../../../types/entities';
import { Logger } from '../../../../engine/diagnostics/Logger';

interface RemindersSkillViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

type ReminderFilterTab = 'upcoming' | 'recurring' | 'completed';

const TIME_PRESETS = [
  { label: '+15m', value: 'in 15 minutes' },
  { label: '+1h', value: 'in 1 hour' },
  { label: '+3h', value: 'in 3 hours' },
  { label: 'Tonight 8pm', value: 'tonight at 8pm' },
  { label: 'Tomorrow 9am', value: 'tomorrow at 9am' },
];

export const RemindersSkillView: React.FC<RemindersSkillViewProps> = ({ onBack, onOpenDetails }) => {
  const theme = useTheme();
  const reminders = useRemindersStore((s) => s.reminders);
  const [title, setTitle] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<string>('in 1 hour');
  const [customDue, setCustomDue] = useState('');
  const [leadTimeMinutes, setLeadTimeMinutes] = useState<number>(15);
  const [recurrence, setRecurrence] = useState<RecurrenceRule>('none');
  const [activeTab, setActiveTab] = useState<ReminderFilterTab>('upcoming');

  useEffect(() => {
    void useRemindersStore.getState().hydrate();
  }, []);

  const filteredReminders = useMemo(() => {
    const sorted = [...reminders].sort((a, b) => a.timestamp - b.timestamp);
    switch (activeTab) {
      case 'recurring':
        return sorted.filter((r) => !r.isCompleted && r.recurrence && r.recurrence !== 'none');
      case 'completed':
        return sorted.filter((r) => Boolean(r.isCompleted));
      case 'upcoming':
      default:
        return sorted.filter((r) => !r.isCompleted);
    }
  }, [reminders, activeTab]);

  const counts = useMemo(
    () => ({
      upcoming: reminders.filter((r) => !r.isCompleted).length,
      recurring: reminders.filter((r) => !r.isCompleted && r.recurrence && r.recurrence !== 'none').length,
      completed: reminders.filter((r) => Boolean(r.isCompleted)).length,
    }),
    [reminders]
  );

  const handleCreateReminder = async () => {
    const reminderTitle = title.trim();
    if (!reminderTitle) return;

    triggerHaptic('medium');
    const dueText = customDue.trim() || selectedPreset;
    const timestamp = parseReminderTimestamp(dueText);

    const store = useRemindersStore.getState();
    const newReminder = store.addReminder(reminderTitle, dueText, timestamp, {
      recurrence,
      leadTimeMinutes,
    });

    try {
      const { notificationId, advanceNotificationId } = await scheduleReminderNotifications(
        reminderTitle,
        timestamp,
        newReminder.id,
        leadTimeMinutes,
        'reminder'
      );
      store.setNotificationIds(newReminder.id, notificationId, advanceNotificationId);
    } catch (e) {
      Logger.debug('RemindersSkillView', 'scheduleReminderNotifications failed in simulator/test', {
        error: e instanceof Error ? e.message : String(e),
      });
    }

    setTitle('');
    setCustomDue('');
  };

  const handleSnooze = async (item: ReminderItem) => {
    triggerHaptic('selection');
    const store = useRemindersStore.getState();
    await cancelReminderNotifications(item.notificationId, item.advanceNotificationId).catch(() => undefined);
    store.snoozeReminder(item.id, 10);
    const updated = useRemindersStore.getState().reminders.find((r) => r.id === item.id);
    if (updated) {
      try {
        const { notificationId, advanceNotificationId } = await scheduleReminderNotifications(
          updated.title,
          updated.timestamp,
          updated.id,
          updated.leadTimeMinutes ?? 0,
          'reminder'
        );
        store.setNotificationIds(updated.id, notificationId, advanceNotificationId);
      } catch (e) {
        Logger.debug('RemindersSkillView', 'Failed to reschedule snoozed reminder', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  };

  const handleComplete = async (item: ReminderItem) => {
    triggerHaptic('medium');
    const store = useRemindersStore.getState();
    await cancelReminderNotifications(item.notificationId, item.advanceNotificationId).catch(() => undefined);
    const { nextOccurrence } = store.completeReminder(item.id);
    if (nextOccurrence) {
      try {
        const { notificationId, advanceNotificationId } = await scheduleReminderNotifications(
          nextOccurrence.title,
          nextOccurrence.timestamp,
          nextOccurrence.id,
          nextOccurrence.leadTimeMinutes ?? 0,
          'reminder'
        );
        store.setNotificationIds(nextOccurrence.id, notificationId, advanceNotificationId);
      } catch (e) {
        Logger.debug('RemindersSkillView', 'Failed to schedule next recurring reminder', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  };

  const handleCancel = async (item: ReminderItem) => {
    triggerHaptic('medium');
    await cancelReminderNotifications(item.notificationId, item.advanceNotificationId).catch(() => undefined);
    useRemindersStore.getState().cancelReminder(item.id);
  };

  const tabs: Array<{ id: ReminderFilterTab; label: string; count: number }> = [
    { id: 'upcoming', label: 'Upcoming', count: counts.upcoming },
    { id: 'recurring', label: 'Recurring', count: counts.recurring },
    { id: 'completed', label: 'Done', count: counts.completed },
  ];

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
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Reminders & Alerts</Text>
          <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>
            {counts.upcoming} active alert{counts.upcoming === 1 ? '' : 's'}
          </Text>
        </View>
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

      <FlatList
        data={filteredReminders}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.cardBorder,
                },
              ]}
            >
              <Text style={[styles.cardHeading, { color: theme.textPrimary }]}>
                Schedule Reminder
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                  },
                ]}
                placeholder="What do you want to be reminded about?"
                placeholderTextColor={theme.textMuted}
                value={title}
                onChangeText={setTitle}
              />

              <Text style={[styles.subLabel, { color: theme.textSecondary }]}>When:</Text>
              <View style={styles.presetRow}>
                {TIME_PRESETS.map((p) => {
                  const isSelected = selectedPreset === p.value && !customDue;
                  return (
                    <TouchableOpacity
                      key={p.label}
                      onPress={() => {
                        triggerHaptic('selection');
                        setSelectedPreset(p.value);
                        setCustomDue('');
                      }}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: isSelected ? theme.activeTabBg : theme.chipBg,
                          borderColor: isSelected ? theme.accentPrimary : theme.chipBorder,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Time preset ${p.label}`}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text
                        style={[
                          styles.presetText,
                          {
                            color: isSelected ? theme.accentPrimary : theme.textSecondary,
                            fontWeight: isSelected ? '700' : '500',
                          },
                        ]}
                      >
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TextInput
                style={[
                  styles.inputSmall,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                  },
                ]}
                placeholder="Or custom (e.g. 'Friday at 3pm', 'in 45 mins', 'May 20')..."
                placeholderTextColor={theme.textMuted}
                value={customDue}
                onChangeText={setCustomDue}
              />

              <Text style={[styles.subLabel, { color: theme.textSecondary }]}>Advance Alert:</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalChipRow}
              >
                {LEAD_TIME_OPTIONS.slice(0, 5).map((opt) => {
                  const isSelected = leadTimeMinutes === opt.minutes;
                  return (
                    <TouchableOpacity
                      key={opt.minutes}
                      onPress={() => {
                        triggerHaptic('selection');
                        setLeadTimeMinutes(opt.minutes);
                      }}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: isSelected ? theme.activeTabBg : theme.chipBg,
                          borderColor: isSelected ? theme.accentPrimary : theme.chipBorder,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Advance alert ${opt.label}`}
                    >
                      <Text
                        style={[
                          styles.presetText,
                          {
                            color: isSelected ? theme.accentPrimary : theme.textSecondary,
                            fontWeight: isSelected ? '700' : '500',
                          },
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
                contentContainerStyle={styles.horizontalChipRow}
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
                        styles.presetChip,
                        {
                          backgroundColor: isSelected ? theme.activeTabBg : theme.chipBg,
                          borderColor: isSelected ? theme.accentPrimary : theme.chipBorder,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Repeat ${opt.label}`}
                    >
                      <Text
                        style={[
                          styles.presetText,
                          {
                            color: isSelected ? theme.accentPrimary : theme.textSecondary,
                            fontWeight: isSelected ? '700' : '500',
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: title.trim() ? theme.accentPrimary : theme.chipBg,
                  },
                ]}
                onPress={() => void handleCreateReminder()}
                disabled={!title.trim()}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Create reminder"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <AppIcon
                  name="clock"
                  size={16}
                  color={title.trim() ? theme.primaryActionText : theme.textMuted}
                  strokeWidth={2.2}
                />
                <Text
                  style={[
                    styles.primaryBtnText,
                    { color: title.trim() ? theme.primaryActionText : theme.textMuted },
                  ]}
                >
                  Schedule Reminder
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.filterRow}>
              {tabs.map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <TouchableOpacity
                    key={tab.id}
                    onPress={() => {
                      triggerHaptic('selection');
                      setActiveTab(tab.id);
                    }}
                    style={[
                      styles.filterTab,
                      {
                        backgroundColor: isSelected ? theme.activeTabBg : theme.chipBg,
                        borderColor: isSelected ? theme.accentPrimary : theme.chipBorder,
                      },
                    ]}
                    accessibilityRole="tab"
                    accessibilityLabel={`${tab.label} reminders (${tab.count})`}
                    accessibilityState={{ selected: isSelected }}
                  >
                    <Text
                      style={[
                        styles.filterTabText,
                        {
                          color: isSelected ? theme.accentPrimary : theme.textSecondary,
                          fontWeight: isSelected ? '700' : '500',
                        },
                      ]}
                    >
                      {tab.label} ({tab.count})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        }
        renderItem={({ item }) => (
          <View
            style={[
              styles.card,
              styles.itemCard,
              { backgroundColor: theme.card, borderColor: theme.cardBorder },
            ]}
          >
            <View style={styles.cardInner}>
              <TouchableOpacity
                onPress={() => {
                  if (!item.isCompleted) void handleComplete(item);
                }}
                disabled={Boolean(item.isCompleted)}
                style={[
                  styles.iconContainer,
                  {
                    backgroundColor: item.isCompleted ? theme.chipBg : theme.activeTabBg,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={item.isCompleted ? 'Completed' : 'Mark reminder complete'}
              >
                <AppIcon
                  name={item.isCompleted ? 'check' : 'clock'}
                  size={18}
                  color={item.isCompleted ? theme.accentSecondary : theme.accentPrimary}
                />
              </TouchableOpacity>
              <View style={styles.cardDetails}>
                <View style={styles.itemHeader}>
                  <Text
                    style={[
                      styles.itemTitle,
                      {
                        color: item.isCompleted ? theme.textMuted : theme.textPrimary,
                        textDecorationLine: item.isCompleted ? 'line-through' : 'none',
                      },
                    ]}
                    numberOfLines={2}
                  >
                    {item.title}
                  </Text>
                  <TouchableOpacity
                    onPress={() => void handleCancel(item)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel reminder"
                  >
                    <AppIcon name="trash-2" size={16} color={theme.accentDanger} />
                  </TouchableOpacity>
                </View>

                <View style={styles.badgeRow}>
                  <Text style={[styles.timeText, { color: theme.accentSecondary }]}>
                    {formatScheduleLabel(item.timestamp)}
                  </Text>
                  {item.recurrence && item.recurrence !== 'none' && (
                    <View style={[styles.metaPill, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}>
                      <Text style={[styles.metaPillText, { color: theme.accentPrimary }]}>
                        {item.recurrence}
                      </Text>
                    </View>
                  )}
                  {(item.leadTimeMinutes ?? 0) > 0 && (
                    <View style={[styles.metaPill, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}>
                      <Text style={[styles.metaPillText, { color: theme.textSecondary }]}>
                        -{item.leadTimeMinutes}m alert
                      </Text>
                    </View>
                  )}
                </View>

                {!item.isCompleted && (
                  <View style={styles.metaRow}>
                    <TouchableOpacity
                      onPress={() => void handleComplete(item)}
                      style={[
                        styles.snoozeBtn,
                        { backgroundColor: theme.activeTabBg, borderColor: theme.accentPrimary },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Complete reminder"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={[styles.snoozeText, { color: theme.accentPrimary }]}>Done</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => void handleSnooze(item)}
                      style={[
                        styles.snoozeBtn,
                        { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Snooze reminder by 10 minutes"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={[styles.snoozeText, { color: theme.textSecondary }]}>+10m Snooze</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <AppIcon name="clock" size={36} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No reminders in this view.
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
    gap: DesignTokens.spacing.md,
  },
  headerBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: { flex: 1 },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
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
  itemCard: {
    marginBottom: DesignTokens.spacing.sm,
  },
  cardHeading: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: DesignTokens.spacing.sm,
  },
  input: {
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 14,
    marginBottom: DesignTokens.spacing.sm,
  },
  inputSmall: {
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: Platform.OS === 'ios' ? 10 : 8,
    fontSize: 13,
    marginBottom: DesignTokens.spacing.sm,
  },
  subLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 4,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: DesignTokens.spacing.sm,
  },
  horizontalChipRow: {
    gap: 8,
    paddingBottom: 6,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
  },
  presetText: {
    fontSize: 12,
  },
  primaryBtn: {
    marginTop: DesignTokens.spacing.sm,
    borderRadius: DesignTokens.borderRadius.md,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: DesignTokens.spacing.md,
  },
  filterTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
  },
  filterTabText: {
    fontSize: 12,
  },
  cardInner: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: DesignTokens.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardDetails: {
    flex: 1,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  itemTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  timeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  metaPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
  },
  metaPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  snoozeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
  },
  snoozeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    gap: 10,
  },
  emptyText: {
    fontSize: 14,
  },
});
