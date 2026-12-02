import React, { useMemo, useState } from 'react';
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
import { AppIcon, type IconName } from '../../../components/AppIcon';
import { useNotesStore } from '../../../../state/useNotesStore';
import type { NoteCategory, NoteChecklistItem, NoteItem, TaskPriority } from '../../../../types/entities';

export interface NotesSkillViewProps {
  onBack: () => void;
  onOpenDetails?: () => void;
  initialCategory?: 'all' | NoteCategory;
}

type FilterCategory = 'all' | NoteCategory;

const FILTER_TABS: { id: FilterCategory; label: string; icon: IconName }[] = [
  { id: 'all', label: 'All', icon: 'layers' },
  { id: 'note', label: 'Notes', icon: 'file-text' },
  { id: 'task', label: 'Tasks', icon: 'check-square' },
  { id: 'meeting', label: 'Meetings', icon: 'clipboard' },
];

const CREATE_TYPES: { id: NoteCategory; label: string }[] = [
  { id: 'note', label: 'Note' },
  { id: 'task', label: 'Task' },
  { id: 'meeting', label: 'Meeting' },
];

const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'urgent'];

function buildMeetingChecklist(raw: string): NoteChecklistItem[] {
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const actionLines = lines.filter((l) =>
    /todo|action item|task|follow up|assign|^\[\s?\]/i.test(l)
  );
  const source = actionLines.length > 0 ? actionLines : lines.slice(-2);
  return source
    .map((line, idx) => ({
      id: `mchk-${Date.now()}-${idx}`,
      text: line.replace(/^[•\-\d.\[\]\s]+/, '').trim(),
      isCompleted: false,
    }))
    .filter((item) => item.text.length > 0);
}

export const NotesSkillView: React.FC<NotesSkillViewProps> = ({
  onBack,
  onOpenDetails,
  initialCategory = 'all',
}) => {
  const theme = useTheme();
  const notes = useNotesStore((s) => s.notes);

  const [activeFilter, setActiveFilter] = useState<FilterCategory>(initialCategory);
  const [composeType, setComposeType] = useState<NoteCategory>(
    initialCategory === 'all' ? 'note' : initialCategory
  );
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [searchQuery, setSearchQuery] = useState('');

  const handleSelectFilter = (cat: FilterCategory) => {
    triggerHaptic('selection');
    setActiveFilter(cat);
    if (cat !== 'all') {
      setComposeType(cat);
    }
  };

  const counts = useMemo(() => {
    let noteCount = 0;
    let taskCount = 0;
    let meetingCount = 0;
    for (const item of notes) {
      const cat = item.category || 'note';
      if (cat === 'task') taskCount += 1;
      else if (cat === 'meeting') meetingCount += 1;
      else noteCount += 1;
    }
    return { all: notes.length, note: noteCount, task: taskCount, meeting: meetingCount };
  }, [notes]);

  const filteredNotes = useMemo(() => {
    return useNotesStore.getState().searchNotes(searchQuery, activeFilter);
  }, [notes, searchQuery, activeFilter]);

  const canSave =
    composeType === 'task'
      ? newTitle.trim().length > 0
      : Boolean(newTitle.trim() || newContent.trim());

  const handleSaveItem = () => {
    if (!canSave) return;
    triggerHaptic('medium');
    const store = useNotesStore.getState();

    if (composeType === 'task') {
      store.addNote(newTitle.trim(), newContent.trim(), ['task'], {
        category: 'task',
        priority,
      });
    } else if (composeType === 'meeting') {
      const checklist = buildMeetingChecklist(newContent);
      store.addNote(newTitle.trim() || 'Meeting Notes', newContent.trim(), ['meeting', 'minutes'], {
        category: 'meeting',
        checklist,
        meetingMeta: {
          summary: newContent.trim().split('\n')[0] || '',
          decisions: [],
          actionItems: checklist.map((c) => c.text),
          originalTranscript: newContent.trim(),
        },
      });
    } else {
      store.addNote(newTitle.trim() || 'Untitled Note', newContent.trim(), [], {
        category: 'note',
      });
    }

    setNewTitle('');
    setNewContent('');
  };

  const getPriorityColor = (p: TaskPriority) => {
    switch (p) {
      case 'urgent':
      case 'high':
        return theme.accentDanger;
      case 'medium':
        return theme.accentWarning;
      case 'low':
        return theme.accentSecondary;
    }
  };

  const getCategoryColor = (cat: NoteCategory) => {
    switch (cat) {
      case 'task':
        return theme.accentWarning;
      case 'meeting':
        return theme.accentSecondary;
      default:
        return theme.accentPrimary;
    }
  };

  const renderItem = ({ item }: { item: NoteItem }) => {
    const category: NoteCategory = item.category || 'note';
    const catColor = getCategoryColor(category);
    const pColor = item.priority ? getPriorityColor(item.priority) : theme.accentWarning;

    return (
      <View
        style={[
          styles.card,
          styles.itemCard,
          { backgroundColor: theme.card, borderColor: theme.cardBorder },
        ]}
      >
        <View style={styles.cardInner}>
          {category === 'task' ? (
            <TouchableOpacity
              onPress={() => {
                triggerHaptic('selection');
                useNotesStore.getState().toggleComplete(item.id);
              }}
              style={[styles.iconContainer, { backgroundColor: theme.activeTabBg }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: Boolean(item.isCompleted) }}
              accessibilityLabel={`Toggle task ${item.title}`}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <AppIcon
                name={item.isCompleted ? 'check-circle' : 'circle'}
                size={20}
                color={item.isCompleted ? theme.accentSecondary : theme.accentPrimary}
              />
            </TouchableOpacity>
          ) : (
            <View style={[styles.iconContainer, { backgroundColor: theme.activeTabBg }]}>
              <AppIcon
                name={category === 'meeting' ? 'clipboard' : 'file-text'}
                size={20}
                color={catColor}
              />
            </View>
          )}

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
              <View style={styles.itemActions}>
                <TouchableOpacity
                  onPress={() => {
                    triggerHaptic('selection');
                    useNotesStore.getState().togglePin(item.id);
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel={item.isPinned ? 'Unpin note' : 'Pin note'}
                >
                  <AppIcon
                    name="map-pin"
                    size={16}
                    color={item.isPinned ? theme.accentPrimary : theme.textMuted}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    triggerHaptic('medium');
                    useNotesStore.getState().deleteNote(item.id);
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Delete note"
                >
                  <AppIcon name="trash-2" size={16} color={theme.accentDanger} />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.badgeRow}>
              <View
                style={[
                  styles.categoryBadge,
                  { backgroundColor: `${catColor}20`, borderColor: `${catColor}40` },
                ]}
              >
                <Text style={[styles.categoryBadgeText, { color: catColor }]}>
                  {category.toUpperCase()}
                </Text>
              </View>
              {category === 'task' && item.priority && (
                <View
                  style={[
                    styles.categoryBadge,
                    { backgroundColor: `${pColor}20`, borderColor: `${pColor}40` },
                  ]}
                >
                  <Text style={[styles.categoryBadgeText, { color: pColor }]}>
                    {item.priority.toUpperCase()}
                  </Text>
                </View>
              )}
              {item.dueDate && (
                <Text style={[styles.metaText, { color: theme.textMuted }]}>
                  Due: {item.dueDate}
                </Text>
              )}
            </View>

            {Boolean(item.content) && (
              <Text style={[styles.itemBody, { color: theme.textSecondary }]} numberOfLines={4}>
                {item.content}
              </Text>
            )}

            {item.checklist && item.checklist.length > 0 && (
              <View style={styles.checklistWrap}>
                {item.checklist.map((chk) => (
                  <TouchableOpacity
                    key={chk.id}
                    onPress={() => {
                      triggerHaptic('selection');
                      useNotesStore.getState().toggleChecklistItem(item.id, chk.id);
                    }}
                    style={styles.checklistRow}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: chk.isCompleted }}
                    accessibilityLabel={`Toggle action item ${chk.text}`}
                  >
                    <AppIcon
                      name={chk.isCompleted ? 'check-circle' : 'circle'}
                      size={15}
                      color={chk.isCompleted ? theme.accentSecondary : theme.textMuted}
                    />
                    <Text
                      style={[
                        styles.checklistText,
                        {
                          color: chk.isCompleted ? theme.textMuted : theme.textSecondary,
                          textDecorationLine: chk.isCompleted ? 'line-through' : 'none',
                        },
                      ]}
                    >
                      {chk.text}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        </View>
      </View>
    );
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
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Notes</Text>
          <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>
            {counts.note} notes • {counts.task} tasks • {counts.meeting} meetings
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
        data={filteredNotes}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <>
            {/* Category Filter Bar */}
            <View style={styles.filterRow}>
              {FILTER_TABS.map((tab) => {
                const isActive = activeFilter === tab.id;
                const count = counts[tab.id];
                return (
                  <TouchableOpacity
                    key={tab.id}
                    onPress={() => handleSelectFilter(tab.id)}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: isActive ? theme.activeTabBg : theme.chipBg,
                        borderColor: isActive ? theme.accentPrimary : theme.chipBorder,
                      },
                    ]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isActive }}
                    accessibilityLabel={`Filter by ${tab.label}`}
                  >
                    <AppIcon
                      name={tab.icon}
                      size={14}
                      color={isActive ? theme.accentPrimary : theme.textSecondary}
                    />
                    <Text
                      style={[
                        styles.filterChipText,
                        { color: isActive ? theme.accentPrimary : theme.textSecondary },
                      ]}
                    >
                      {tab.label} ({count})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Unified Create Card */}
            <View
              style={[
                styles.card,
                { backgroundColor: theme.card, borderColor: theme.cardBorder },
              ]}
            >
              <View style={styles.composerHeader}>
                <Text style={[styles.cardHeading, { color: theme.textPrimary }]}>
                  New {composeType === 'task' ? 'Task' : composeType === 'meeting' ? 'Meeting Note' : 'Note'}
                </Text>
                <View style={styles.typeSwitcher}>
                  {CREATE_TYPES.map((t) => {
                    const selected = composeType === t.id;
                    return (
                      <TouchableOpacity
                        key={t.id}
                        onPress={() => {
                          triggerHaptic('selection');
                          setComposeType(t.id);
                        }}
                        style={[
                          styles.typePill,
                          {
                            backgroundColor: selected ? theme.activeTabBg : theme.chipBg,
                            borderColor: selected ? theme.accentPrimary : theme.chipBorder,
                          },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`Create ${t.label}`}
                      >
                        <Text
                          style={[
                            styles.typePillText,
                            { color: selected ? theme.accentPrimary : theme.textSecondary },
                          ]}
                        >
                          {t.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <TextInput
                style={[
                  styles.input,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                  },
                ]}
                placeholder={
                  composeType === 'task'
                    ? 'What needs to be done?'
                    : composeType === 'meeting'
                      ? 'Meeting title...'
                      : 'Title (optional)...'
                }
                placeholderTextColor={theme.textMuted}
                value={newTitle}
                onChangeText={setNewTitle}
              />

              {composeType === 'task' && (
                <View style={styles.priorityRow}>
                  <Text style={[styles.priorityLabel, { color: theme.textSecondary }]}>Priority:</Text>
                  {PRIORITIES.map((p) => {
                    const isSelected = priority === p;
                    const color = getPriorityColor(p);
                    return (
                      <TouchableOpacity
                        key={p}
                        onPress={() => {
                          triggerHaptic('selection');
                          setPriority(p);
                        }}
                        style={[
                          styles.priorityChip,
                          {
                            backgroundColor: isSelected ? `${color}20` : theme.chipBg,
                            borderColor: isSelected ? color : theme.chipBorder,
                          },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`Set priority ${p}`}
                      >
                        <Text
                          style={[
                            styles.priorityChipText,
                            { color: isSelected ? color : theme.textSecondary },
                          ]}
                        >
                          {p.charAt(0).toUpperCase() + p.slice(1)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              <TextInput
                style={[
                  styles.textArea,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                  },
                ]}
                placeholder={
                  composeType === 'task'
                    ? 'Details or notes (optional)...'
                    : composeType === 'meeting'
                      ? 'Paste transcript or notes (lines with TODO / Action item become checklist items)...'
                      : 'Type your note content...'
                }
                placeholderTextColor={theme.textMuted}
                value={newContent}
                onChangeText={setNewContent}
                multiline
              />

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  { backgroundColor: canSave ? theme.accentPrimary : theme.chipBg },
                ]}
                onPress={handleSaveItem}
                disabled={!canSave}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`Save ${composeType}`}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <AppIcon
                  name="plus"
                  size={16}
                  color={canSave ? theme.primaryActionText : theme.textMuted}
                  strokeWidth={2.5}
                />
                <Text
                  style={[
                    styles.primaryBtnText,
                    { color: canSave ? theme.primaryActionText : theme.textMuted },
                  ]}
                >
                  Save {composeType === 'task' ? 'Task' : composeType === 'meeting' ? 'Meeting Note' : 'Note'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Search Input */}
            {notes.length > 0 && (
              <View
                style={[
                  styles.searchContainer,
                  { backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
                ]}
              >
                <AppIcon name="search" size={16} color={theme.textMuted} />
                <TextInput
                  style={[styles.searchInput, { color: theme.textPrimary }]}
                  placeholder="Search notes, tasks, and meetings..."
                  placeholderTextColor={theme.textMuted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setSearchQuery('')}
                    accessibilityRole="button"
                    accessibilityLabel="Clear search text"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <AppIcon name="close" size={16} color={theme.textMuted} />
                  </TouchableOpacity>
                )}
              </View>
            )}

            <Text style={[styles.sectionHeading, { color: theme.textSecondary }]}>
              {activeFilter === 'all'
                ? 'All Saved Items'
                : activeFilter === 'task'
                  ? 'Tasks'
                  : activeFilter === 'meeting'
                    ? 'Meeting Notes'
                    : 'Notes'}
            </Text>
          </>
        }
        renderItem={renderItem}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <AppIcon name="file-text" size={36} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              {searchQuery ? 'No items match your search.' : 'No items saved yet.'}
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
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.sm + 6,
    paddingBottom: DesignTokens.spacing.sm + 2,
    gap: DesignTokens.spacing.sm + 4,
  },
  headerBtn: { padding: DesignTokens.spacing.xs },
  headerTitleWrap: { flex: 1 },
  headerTitle: { fontSize: 20, fontWeight: '700' },
  headerSubtitle: { fontSize: 13, marginTop: 2 },
  listContent: { padding: DesignTokens.spacing.md },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DesignTokens.spacing.xs + 2,
    marginBottom: DesignTokens.spacing.sm + 4,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.xs,
    paddingHorizontal: DesignTokens.spacing.sm + 2,
    paddingVertical: DesignTokens.spacing.xs + 2,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
  },
  filterChipText: { fontSize: 12, fontWeight: '600' },
  card: {
    padding: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.xl,
    borderWidth: 1,
    marginBottom: DesignTokens.spacing.sm + 6,
    ...Platform.select({
      ios: {
        shadowColor: DesignTokens.colors.backgroundDark,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
      },
      android: { elevation: 1 },
    }),
  },
  composerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: DesignTokens.spacing.sm + 4,
  },
  cardHeading: { fontSize: 15, fontWeight: '700' },
  typeSwitcher: { flexDirection: 'row', gap: DesignTokens.spacing.xs },
  typePill: {
    paddingHorizontal: DesignTokens.spacing.sm,
    paddingVertical: DesignTokens.spacing.xs,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
  },
  typePillText: { fontSize: 11, fontWeight: '600' },
  input: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: DesignTokens.spacing.sm,
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md + 2,
    paddingHorizontal: DesignTokens.spacing.sm + 4,
    paddingVertical: DesignTokens.spacing.sm + 2,
  },
  priorityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: DesignTokens.spacing.xs + 2,
    marginBottom: DesignTokens.spacing.sm,
  },
  priorityLabel: { fontSize: 12, fontWeight: '600' },
  priorityChip: {
    paddingHorizontal: DesignTokens.spacing.sm,
    paddingVertical: DesignTokens.spacing.xs,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
  },
  priorityChipText: { fontSize: 11, fontWeight: '600' },
  textArea: {
    fontSize: 13,
    minHeight: 70,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md + 2,
    paddingHorizontal: DesignTokens.spacing.sm + 4,
    paddingVertical: DesignTokens.spacing.sm + 2,
    marginBottom: DesignTokens.spacing.sm + 2,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: DesignTokens.spacing.sm + 4,
    borderRadius: DesignTokens.borderRadius.md + 2,
    gap: DesignTokens.spacing.sm,
  },
  primaryBtnText: { fontWeight: '700', fontSize: 14 },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md + 2,
    paddingHorizontal: DesignTokens.spacing.sm + 4,
    paddingVertical: DesignTokens.spacing.sm,
    marginBottom: DesignTokens.spacing.sm + 6,
    gap: DesignTokens.spacing.sm,
  },
  searchInput: { flex: 1, fontSize: 14 },
  sectionHeading: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: DesignTokens.spacing.sm + 2,
    paddingHorizontal: DesignTokens.spacing.xs,
  },
  itemCard: { marginBottom: DesignTokens.spacing.sm + 2, padding: DesignTokens.spacing.sm + 6 },
  cardInner: { flexDirection: 'row', alignItems: 'flex-start' },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: DesignTokens.borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: DesignTokens.spacing.sm + 4,
  },
  cardDetails: { flex: 1 },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: DesignTokens.spacing.xs,
  },
  itemTitle: { fontSize: 15, fontWeight: '600', flex: 1, marginRight: DesignTokens.spacing.sm },
  itemActions: { flexDirection: 'row', alignItems: 'center', gap: DesignTokens.spacing.sm + 2 },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: DesignTokens.spacing.xs + 2,
    marginBottom: DesignTokens.spacing.xs + 2,
  },
  categoryBadge: {
    paddingHorizontal: DesignTokens.spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: DesignTokens.borderRadius.sm,
    borderWidth: 1,
  },
  categoryBadgeText: { fontSize: 10, fontWeight: '700' },
  metaText: { fontSize: 11 },
  itemBody: { fontSize: 13, lineHeight: 18 },
  checklistWrap: { marginTop: DesignTokens.spacing.sm, gap: DesignTokens.spacing.xs + 2 },
  checklistRow: { flexDirection: 'row', alignItems: 'center', gap: DesignTokens.spacing.xs + 2 },
  checklistText: { fontSize: 12, flex: 1 },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: DesignTokens.spacing.xl + 8,
    gap: DesignTokens.spacing.sm + 2,
  },
  emptyText: { fontSize: 13, textAlign: 'center' },
});
