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
import { useTasksStore } from '../../../../state/useTasksStore';

interface TasksSkillViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
}

type Priority = 'low' | 'medium' | 'high';
type FilterStatus = 'all' | 'pending' | 'completed';

export const TasksSkillView: React.FC<TasksSkillViewProps> = ({ onBack, onOpenDetails }) => {
  const theme = useTheme();
  const tasks = useTasksStore((s) => s.tasks);
  const [newTitle, setNewTitle] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [filter, setFilter] = useState<FilterStatus>('all');

  const pendingCount = tasks.filter((t) => !t.isCompleted).length;

  const filteredTasks = tasks.filter((t) => {
    if (filter === 'pending') return !t.isCompleted;
    if (filter === 'completed') return t.isCompleted;
    return true;
  });

  const handleAddTask = () => {
    if (newTitle.trim()) {
      useTasksStore.getState().addTask(newTitle.trim(), priority);
      setNewTitle('');
    }
  };

  const getPriorityColor = (p: Priority) => {
    switch (p) {
      case 'high':
        return theme.accentDanger;
      case 'medium':
        return theme.accentWarning;
      case 'low':
        return theme.accentSecondary;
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
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Tasks & To-Dos</Text>
          <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>
            {pendingCount} pending • {tasks.length} total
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
        data={filteredTasks}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <>
            {/* Create Task Card */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.cardBorder,
                },
              ]}
            >
              <Text style={[styles.cardHeading, { color: theme.textPrimary }]}>Add New Task</Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                  },
                ]}
                placeholder="What needs to be done?"
                placeholderTextColor={theme.textMuted}
                value={newTitle}
                onChangeText={setNewTitle}
              />

              {/* Priority Selector */}
              <View style={styles.priorityRow}>
                <Text style={[styles.priorityLabel, { color: theme.textSecondary }]}>Priority:</Text>
                {(['low', 'medium', 'high'] as Priority[]).map((p) => {
                  const isSelected = priority === p;
                  const color = getPriorityColor(p);
                  return (
                    <TouchableOpacity
                      key={p}
                      onPress={() => setPriority(p)}
                      style={[
                        styles.priorityChip,
                        {
                          backgroundColor: isSelected ? `${color}20` : theme.chipBg,
                          borderColor: isSelected ? color : theme.chipBorder,
                        },
                      ]}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={`Set priority ${p}`}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <View
                        style={[
                          styles.priorityDot,
                          { backgroundColor: color },
                        ]}
                      />
                      <Text
                        style={[
                          styles.priorityChipText,
                          {
                            color: isSelected ? color : theme.textSecondary,
                            fontWeight: isSelected ? '700' : '500',
                          },
                        ]}
                      >
                        {p.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: newTitle.trim() ? theme.accentPrimary : theme.chipBg,
                  },
                ]}
                onPress={handleAddTask}
                disabled={!newTitle.trim()}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Add new task"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <AppIcon
                  name="plus"
                  size={16}
                  color={newTitle.trim() ? theme.primaryActionText : theme.textMuted}
                  strokeWidth={2.5}
                />
                <Text
                  style={[
                    styles.primaryBtnText,
                    { color: newTitle.trim() ? theme.primaryActionText : theme.textMuted },
                  ]}
                >
                  Add Task
                </Text>
              </TouchableOpacity>
            </View>

            {/* Filter Tabs */}
            <View style={styles.filterRow}>
              {(['all', 'pending', 'completed'] as FilterStatus[]).map((tab) => {
                const isActive = filter === tab;
                return (
                  <TouchableOpacity
                    key={tab}
                    onPress={() => setFilter(tab)}
                    style={[
                      styles.filterTab,
                      {
                        backgroundColor: isActive ? theme.activeTabBg : 'transparent',
                        borderColor: isActive ? theme.accentPrimary : theme.border,
                      },
                    ]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isActive }}
                    accessibilityLabel={`Filter ${tab} tasks`}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text
                      style={[
                        styles.filterTabText,
                        {
                          color: isActive ? theme.accentPrimary : theme.textSecondary,
                          fontWeight: isActive ? '700' : '500',
                        },
                      ]}
                    >
                      {tab.charAt(0).toUpperCase() + tab.slice(1)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        }
        renderItem={({ item }) => {
          const pColor = getPriorityColor(item.priority as Priority);
          return (
            <TouchableOpacity
              style={[
                styles.card,
                styles.itemCard,
                { backgroundColor: theme.card, borderColor: theme.cardBorder },
              ]}
              onPress={() => useTasksStore.getState().toggleComplete(item.id)}
              activeOpacity={0.7}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: item.isCompleted }}
              accessibilityLabel={`Task: ${item.title}. ${item.isCompleted ? 'Completed' : 'Pending'}. Double tap to toggle.`}
            >
              <View style={styles.cardInner}>
                <View style={[styles.iconContainer, { backgroundColor: theme.activeTabBg }]}>
                  <AppIcon
                    name={item.isCompleted ? 'check-circle' : 'circle'}
                    size={20}
                    color={item.isCompleted ? theme.accentSecondary : theme.accentPrimary}
                  />
                </View>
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
                      onPress={() => useTasksStore.getState().deleteTask(item.id)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel="Delete task"
                    >
                      <AppIcon name="trash-2" size={16} color={theme.accentDanger} />
                    </TouchableOpacity>
                  </View>
                  <View style={styles.itemFooter}>
                    <View
                      style={[
                        styles.priorityBadge,
                        { backgroundColor: `${pColor}20`, borderColor: `${pColor}40` },
                      ]}
                    >
                      <Text style={[styles.priorityBadgeText, { color: pColor }]}>
                        {item.priority.toUpperCase()}
                      </Text>
                    </View>
                    {item.dueDate ? (
                      <Text style={[styles.taskDue, { color: theme.textMuted }]}>
                        Due {item.dueDate}
                      </Text>
                    ) : null}
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <AppIcon name="check-square" size={36} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              {filter === 'completed'
                ? 'No completed tasks yet.'
                : filter === 'pending'
                ? 'All tasks completed! Great job.'
                : 'No tasks added yet.'}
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
  input: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  priorityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  priorityLabel: { fontSize: 13, fontWeight: '600' },
  priorityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    gap: 6,
  },
  priorityDot: { width: 6, height: 6, borderRadius: 3 },
  priorityChipText: { fontSize: 11 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 14,
    gap: 8,
  },
  primaryBtnText: { fontWeight: '700', fontSize: 14 },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  filterTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  filterTabText: { fontSize: 12 },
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
  itemTitle: { fontSize: 15, fontWeight: '600', flex: 1, marginRight: 8, lineHeight: 20 },
  itemFooter: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  priorityBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1 },
  priorityBadgeText: { fontSize: 10, fontWeight: '700' },
  taskDue: { fontSize: 11 },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, gap: 10 },
  emptyText: { fontSize: 13, textAlign: 'center' },
});
