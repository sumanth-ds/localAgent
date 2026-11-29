import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  Platform,
} from 'react-native';
import { useTheme, DesignTokens } from '../../../../shared/theme';
import { triggerHaptic } from '../../../../shared/utils/haptics';
import { AppIcon } from '../../../components/AppIcon';
import { useRemindersStore } from '../../../../state/useRemindersStore';
import { scheduleReminderNotification, parseReminderTimestamp } from '../../../../engine/skills/ReminderScheduler';
import { Logger } from '../../../../engine/diagnostics/Logger';

interface RemindersSkillViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

export const RemindersSkillView: React.FC<RemindersSkillViewProps> = ({ onBack, onOpenDetails }) => {
  const theme = useTheme();
  const reminders = useRemindersStore((s) => s.reminders);
  const [title, setTitle] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<string>('in 1 hour');
  const [customDue, setCustomDue] = useState('');

  const timePresets = [
    { label: '+15m', value: 'in 15 minutes' },
    { label: '+1h', value: 'in 1 hour' },
    { label: '+3h', value: 'in 3 hours' },
    { label: 'Tonight 8pm', value: 'tonight at 8pm' },
    { label: 'Tomorrow 9am', value: 'tomorrow at 9am' },
  ];

  const handleCreateReminder = async () => {
    const reminderTitle = title.trim();
    if (!reminderTitle) return;

    const dueText = customDue.trim() || selectedPreset;
    const timestamp = parseReminderTimestamp(dueText);

    const store = useRemindersStore.getState();
    const newReminder = store.addReminder(reminderTitle, dueText, timestamp);

    try {
      const notifId = await scheduleReminderNotification(reminderTitle, timestamp, newReminder.id);
      store.setNotificationId(newReminder.id, notifId);
    } catch (e) {
      Logger.debug('RemindersSkillView', 'scheduleReminderNotification failed in simulator/test', {
        error: e instanceof Error ? e.message : String(e),
      });
      // Notification scheduling can fail in simulator/tests without breaking store
    }

    setTitle('');
    setCustomDue('');
  };

  const handleSnooze = (id: string) => {
    useRemindersStore.getState().snoozeReminder(id, 10);
  };

  const handleCancel = (id: string) => {
    useRemindersStore.getState().cancelReminder(id);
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
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Reminders & Alerts</Text>
          <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>
            {reminders.length} scheduled alert{reminders.length === 1 ? '' : 's'}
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
        data={reminders}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <>
            {/* Create Reminder Card */}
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
                {timePresets.map((p) => {
                  const isSelected = selectedPreset === p.value && !customDue;
                  return (
                    <TouchableOpacity
                      key={p.label}
                      onPress={() => {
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
                placeholder="Or custom time (e.g. 'at 5:30pm', 'in 45 mins')..."
                placeholderTextColor={theme.textMuted}
                value={customDue}
                onChangeText={setCustomDue}
              />

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: title.trim() ? theme.accentPrimary : theme.chipBg,
                  },
                ]}
                onPress={handleCreateReminder}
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

            <Text style={[styles.sectionHeading, { color: theme.textSecondary }]}>
              Scheduled Reminders
            </Text>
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
              <View style={[styles.iconContainer, { backgroundColor: theme.activeTabBg }]}>
                <AppIcon name="clock" size={20} color={theme.accentPrimary} />
              </View>
              <View style={styles.cardDetails}>
                <View style={styles.itemHeader}>
                  <Text style={[styles.itemTitle, { color: theme.textPrimary }]} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleCancel(item.id)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel reminder"
                  >
                    <AppIcon name="trash-2" size={16} color={theme.accentDanger} />
                  </TouchableOpacity>
                </View>
                <View style={styles.metaRow}>
                  <Text style={[styles.timeText, { color: theme.accentSecondary }]}>
                    ⏰ {item.dueTime}
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleSnooze(item.id)}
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
              </View>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <AppIcon name="clock" size={36} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No upcoming reminders scheduled.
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
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 12,
  },
  headerBtn: { padding: 4 },
  headerTitleWrap: { flex: 1 },
  headerTitle: { fontSize: 20, fontWeight: '700' },
  headerSubtitle: { fontSize: 13, marginTop: 2 },
  listContent: { padding: 16 },
  card: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 14,
    ...Platform.select({
      ios: { shadowColor: DesignTokens.colors.backgroundDark, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8 },
      android: { elevation: 1 },
    }),
  },
  cardHeading: { fontSize: 15, fontWeight: '700', marginBottom: 12 },
  subLabel: { fontSize: 12, fontWeight: '600', marginBottom: 6 },
  input: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  inputSmall: {
    fontSize: 13,
    marginBottom: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  presetText: { fontSize: 11 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 14,
    gap: 8,
  },
  primaryBtnText: { fontWeight: '700', fontSize: 14 },
  sectionHeading: { fontSize: 13, fontWeight: '600', marginBottom: 10, paddingHorizontal: 4 },
  itemCard: { marginBottom: 10, padding: 14 },
  cardInner: { flexDirection: 'row', alignItems: 'flex-start' },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  cardDetails: { flex: 1 },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 },
  itemTitle: { fontSize: 15, fontWeight: '600', flex: 1, marginRight: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  timeText: { fontSize: 12, fontWeight: '600' },
  snoozeBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
  snoozeText: { fontSize: 11, fontWeight: '600' },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, gap: 10 },
  emptyText: { fontSize: 13, textAlign: 'center' },
});
