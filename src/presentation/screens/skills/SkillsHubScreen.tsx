import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  FlatList,
  BackHandler,
} from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../../constants/DesignTokens';
import { AppIcon, type IconName } from '../../components/AppIcon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SkillRegistry } from '../../../engine/skills/SkillRegistry';
import { useNotesStore } from '../../../state/useNotesStore';
import { useTasksStore } from '../../../state/useTasksStore';
import { useRemindersStore } from '../../../state/useRemindersStore';
import { useMemoryStore } from '../../../state/useMemoryStore';
import type { SkillId } from '../../../types/skills';

interface SkillsHubScreenProps {
  onBack?: () => void;
  onExecutePrompt?: (prompt: string) => void;
}

export const SkillsHubScreen: React.FC<SkillsHubScreenProps> = ({ onBack, onExecutePrompt }) => {
  const theme = useTheme();
  const registry = SkillRegistry.getInstance();
  const allSkills = registry.getAllSkills();

  const notes = useNotesStore((s) => s.notes);
  const tasks = useTasksStore((s) => s.tasks);
  const reminders = useRemindersStore((s) => s.reminders);
  const memories = useMemoryStore((s) => s.memories);

  const [activeSubView, setActiveSubView] = useState<'hub' | 'notes' | 'tasks' | 'reminders' | 'memories'>('hub');
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeSubView !== 'hub') {
        setActiveSubView('hub');
        return true;
      }
      if (onBack) {
        onBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeSubView, onBack]);

  const renderHubGrid = () => (
    <ScrollView contentContainerStyle={styles.gridContent}>
      {/* Overview Stat Banner */}
      <View style={[styles.statBanner, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
        <View style={styles.statCol}>
          <Text style={[styles.statNum, { color: theme.accentPrimary }]}>14</Text>
          <Text style={[styles.statLabel, { color: theme.textMuted }]}>Local Skills</Text>
        </View>
        <View style={[styles.statDivider, { backgroundColor: theme.border }]} />
        <View style={styles.statCol}>
          <Text style={[styles.statNum, { color: theme.accentSecondary }]}>{notes.length}</Text>
          <Text style={[styles.statLabel, { color: theme.textMuted }]}>Notes</Text>
        </View>
        <View style={[styles.statDivider, { backgroundColor: theme.border }]} />
        <View style={styles.statCol}>
          <Text style={[styles.statNum, { color: '#8B5CF6' }]}>
            {tasks.filter((t) => !t.isCompleted).length}
          </Text>
          <Text style={[styles.statLabel, { color: theme.textMuted }]}>Pending Tasks</Text>
        </View>
      </View>

      {/* 14 Modular Skills Cards */}
      <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>INTEGRATED AI SKILLS</Text>

      <View style={styles.cardGrid}>
        {allSkills.map((skill) => {
          let badgeText = '';
          if (skill.id === 'notes') badgeText = `${notes.length} saved`;
          if (skill.id === 'tasks') badgeText = `${tasks.filter((t) => !t.isCompleted).length} pending`;
          if (skill.id === 'reminders') badgeText = `${reminders.length} scheduled`;
          if (skill.id === 'personal_memory') badgeText = `${memories.length} facts`;

          return (
            <TouchableOpacity
              key={skill.id}
              style={[styles.skillCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
              onPress={() => {
                if (skill.id === 'notes') setActiveSubView('notes');
                else if (skill.id === 'tasks') setActiveSubView('tasks');
                else if (skill.id === 'reminders') setActiveSubView('reminders');
                else if (skill.id === 'personal_memory') setActiveSubView('memories');
                else if (onExecutePrompt) {
                  onExecutePrompt(`Help me use the ${skill.name} skill.`);
                }
              }}
              activeOpacity={0.75}
            >
              <View style={styles.skillCardHeader}>
                <View style={[styles.skillIconBox, { backgroundColor: theme.surfaceElevated }]}>
                  <AppIcon name={getSkillIcon(skill.id)} size={18} color={theme.accentPrimary} />
                </View>
                {badgeText ? (
                  <View style={[styles.badge, { backgroundColor: theme.surfaceElevated }]}>
                    <Text style={[styles.badgeText, { color: theme.accentSecondary }]}>{badgeText}</Text>
                  </View>
                ) : null}
              </View>

              <Text style={[styles.skillName, { color: theme.textPrimary }]}>{skill.name}</Text>
              <Text style={[styles.skillDesc, { color: theme.textMuted }]} numberOfLines={2}>
                {skill.description}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </ScrollView>
  );

  const renderNotesView = () => (
    <View style={styles.subViewContainer}>
      <View style={styles.subHeader}>
        <TouchableOpacity onPress={() => setActiveSubView('hub')} style={styles.backBtn}>
          <AppIcon name="arrow-left" size={18} color={theme.textPrimary} />
          <Text style={[styles.backText, { color: theme.textPrimary }]}>14 Skills</Text>
        </TouchableOpacity>
        <Text style={[styles.subTitle, { color: theme.textPrimary }]}>Local Notes</Text>
      </View>

      <View style={[styles.inputCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
        <TextInput
          style={[styles.input, { color: theme.textPrimary }]}
          placeholder="Note title..."
          placeholderTextColor={theme.textMuted}
          value={newTitle}
          onChangeText={setNewTitle}
        />
        <TextInput
          style={[styles.inputArea, { color: theme.textPrimary }]}
          placeholder="Note content..."
          placeholderTextColor={theme.textMuted}
          value={newContent}
          onChangeText={setNewContent}
          multiline
        />
        <TouchableOpacity
          style={[styles.actionBtn, { backgroundColor: theme.accentPrimary }]}
          onPress={() => {
            if (newTitle.trim() || newContent.trim()) {
              useNotesStore.getState().addNote(newTitle, newContent);
              setNewTitle('');
              setNewContent('');
            }
          }}
        >
          <Text style={styles.actionBtnText}>Save Note</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={notes}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={[styles.itemCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <View style={styles.itemHeader}>
              <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>{item.title}</Text>
              <TouchableOpacity onPress={() => useNotesStore.getState().deleteNote(item.id)}>
                <AppIcon name="trash-2" size={16} color={theme.accentDanger} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.itemBody, { color: theme.textSecondary }]}>{item.content}</Text>
          </View>
        )}
        ListEmptyComponent={<Text style={[styles.emptyText, { color: theme.textMuted }]}>No notes saved yet.</Text>}
      />
    </View>
  );

  const renderTasksView = () => (
    <View style={styles.subViewContainer}>
      <View style={styles.subHeader}>
        <TouchableOpacity onPress={() => setActiveSubView('hub')} style={styles.backBtn}>
          <AppIcon name="arrow-left" size={18} color={theme.textPrimary} />
          <Text style={[styles.backText, { color: theme.textPrimary }]}>14 Skills</Text>
        </TouchableOpacity>
        <Text style={[styles.subTitle, { color: theme.textPrimary }]}>Tasks & To-Dos</Text>
      </View>

      <View style={[styles.inputCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
        <TextInput
          style={[styles.input, { color: theme.textPrimary }]}
          placeholder="New task title..."
          placeholderTextColor={theme.textMuted}
          value={newTitle}
          onChangeText={setNewTitle}
        />
        <TouchableOpacity
          style={[styles.actionBtn, { backgroundColor: theme.accentPrimary }]}
          onPress={() => {
            if (newTitle.trim()) {
              useTasksStore.getState().addTask(newTitle, 'high');
              setNewTitle('');
            }
          }}
        >
          <Text style={styles.actionBtnText}>Add Priority Task</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={tasks}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[styles.itemCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
            onPress={() => useTasksStore.getState().toggleComplete(item.id)}
          >
            <View style={styles.taskRow}>
              <AppIcon
                name={item.isCompleted ? 'check-circle' : 'circle'}
                size={20}
                color={item.isCompleted ? theme.accentSecondary : theme.textMuted}
              />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text
                  style={[
                    styles.itemTitle,
                    {
                      color: item.isCompleted ? theme.textMuted : theme.textPrimary,
                      textDecorationLine: item.isCompleted ? 'line-through' : 'none',
                    },
                  ]}
                >
                  {item.title}
                </Text>
                <Text style={[styles.taskMeta, { color: theme.accentPrimary }]}>
                  {item.priority.toUpperCase()} {item.dueDate ? `• Due ${item.dueDate}` : ''}
                </Text>
              </View>
              <TouchableOpacity onPress={() => useTasksStore.getState().deleteTask(item.id)}>
                <AppIcon name="trash-2" size={16} color={theme.accentDanger} />
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={<Text style={[styles.emptyText, { color: theme.textMuted }]}>No tasks added yet.</Text>}
      />
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="AI Skills Hub"
        subtitle="14 On-Device Privacy Skills"
        showPrivacyBadge={true}
        rightAction={onBack ? {
          icon: <AppIcon name="close" size={20} color={theme.textPrimary} />,
          onPress: onBack,
          label: 'Close',
        } : undefined}
      />
      {activeSubView === 'hub' && renderHubGrid()}
      {activeSubView === 'notes' && renderNotesView()}
      {activeSubView === 'tasks' && renderTasksView()}
      {activeSubView === 'reminders' && renderHubGrid()}
      {activeSubView === 'memories' && renderHubGrid()}
    </View>
  );
};

function getSkillIcon(id: SkillId): IconName {
  switch (id) {
    case 'notes': return 'file-text';
    case 'tasks': return 'check-square';
    case 'reminders': return 'clock';
    case 'calculator': return 'cpu';
    case 'calendar': return 'calendar';
    case 'contacts': return 'users';
    case 'file_search': return 'folder';
    case 'document_summary': return 'book-open';
    case 'translation': return 'globe';
    case 'writing_assistant': return 'edit-3';
    case 'meeting_notes': return 'clipboard';
    case 'personal_memory': return 'brain';
    case 'device_commands': return 'battery-charging';
    case 'agent_orchestrator': return 'layers';
    default: return 'apps';
  }
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  gridContent: { padding: DesignTokens.spacing.md, paddingBottom: 100 },
  statBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    padding: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    marginBottom: DesignTokens.spacing.md,
  },
  statCol: { alignItems: 'center' },
  statNum: { fontSize: 20, fontWeight: '700' },
  statLabel: { ...Typography.smallMeta, marginTop: 2 },
  statDivider: { width: 1, height: 28 },
  sectionTitle: {
    ...Typography.smallMeta,
    letterSpacing: 0.8,
    fontWeight: '700',
    marginBottom: DesignTokens.spacing.sm,
    marginLeft: 4,
  },
  cardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'space-between',
  },
  skillCard: {
    width: '48.5%',
    padding: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    marginBottom: 4,
  },
  skillCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: DesignTokens.spacing.sm,
  },
  skillIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: { fontSize: 9, fontWeight: '700' },
  skillName: { ...Typography.bodyMedium, fontWeight: '700', marginBottom: 2 },
  skillDesc: { ...Typography.smallMeta, fontSize: 11, lineHeight: 14 },
  subViewContainer: { flex: 1, padding: DesignTokens.spacing.md },
  subHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { ...Typography.smallMeta, fontWeight: '600' },
  subTitle: { ...Typography.screenTitle, fontSize: 18 },
  inputCard: { padding: DesignTokens.spacing.md, borderRadius: 12, borderWidth: 1, marginBottom: 14 },
  input: { fontSize: 14, fontWeight: '600', marginBottom: 8 },
  inputArea: { fontSize: 13, height: 60, textAlignVertical: 'top' },
  actionBtn: { padding: 10, borderRadius: 8, alignItems: 'center', marginTop: 8 },
  actionBtnText: { color: '#FFF', fontWeight: '700', fontSize: 13 },
  itemCard: { padding: DesignTokens.spacing.md, borderRadius: 12, borderWidth: 1, marginBottom: 8 },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  itemTitle: { ...Typography.bodyMedium, fontWeight: '600' },
  itemBody: { ...Typography.smallMeta, fontSize: 12, lineHeight: 16 },
  taskRow: { flexDirection: 'row', alignItems: 'center' },
  taskMeta: { fontSize: 10, fontWeight: '700', marginTop: 2 },
  emptyText: { textAlign: 'center', marginTop: 24, ...Typography.secondary },
});
