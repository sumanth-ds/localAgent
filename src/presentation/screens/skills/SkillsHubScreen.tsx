import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  BackHandler,
  Platform,
} from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../../constants/DesignTokens';
import { AppIcon, type IconName } from '../../components/AppIcon';
import { SettingsHeader } from '../settings/SettingsHeader';
import { SettingsScrollView } from '../settings/SettingsScrollView';
import { SettingsRow, SettingsSection } from '../settings/SettingsList';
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
    <SettingsScrollView>
      <SettingsSection title="Assistant skills">
        {allSkills.map((skill, index) => {
          let badgeText = '';
          if (skill.id === 'notes') badgeText = `${notes.length} saved`;
          if (skill.id === 'tasks') badgeText = `${tasks.filter((t) => !t.isCompleted).length} pending`;
          if (skill.id === 'reminders') badgeText = `${reminders.length} scheduled`;
          if (skill.id === 'personal_memory') badgeText = `${memories.length} facts`;

          return (
            <SettingsRow
              key={skill.id}
              icon={getSkillIcon(skill.id)}
              title={skill.name}
              description={skill.description}
              value={badgeText || undefined}
              onPress={() => {
                if (skill.id === 'notes') setActiveSubView('notes');
                else if (skill.id === 'tasks') setActiveSubView('tasks');
                else if (onExecutePrompt) onExecutePrompt(`Help me use the ${skill.name} skill.`);
              }}
              last={index === allSkills.length - 1}
            />
          );
        })}
      </SettingsSection>
    </SettingsScrollView>
  );

  const renderNotesView = () => (
    <View style={styles.subViewContainer}>
      <View style={styles.subHeader}>
        <TouchableOpacity
          onPress={() => setActiveSubView('hub')}
          style={styles.backBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <AppIcon name="arrow-left" size={22} color={theme.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.subTitle, { color: theme.textPrimary }]}>Local Notes</Text>
      </View>

      <View style={[styles.inputCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
        <TextInput
          style={[styles.input, { color: theme.textPrimary, backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}
          placeholder="Note title..."
          placeholderTextColor={theme.textMuted}
          value={newTitle}
          onChangeText={setNewTitle}
        />
        <TextInput
          style={[styles.inputArea, { color: theme.textPrimary, backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}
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
          <Text style={[styles.actionBtnText, { color: theme.primaryActionText }]}>Save Note</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={notes}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={[styles.itemCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <View style={styles.cardInner}>
              <View style={[styles.iconContainer, { backgroundColor: theme.activeTabBg }]}>
                <AppIcon name="file-text" size={20} color={theme.accentPrimary} />
              </View>
              <View style={styles.cardDetails}>
                <View style={styles.itemHeader}>
                  <Text style={[styles.itemTitle, { color: theme.textPrimary }]} numberOfLines={1}>{item.title}</Text>
                  <TouchableOpacity
                    onPress={() => useNotesStore.getState().deleteNote(item.id)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <AppIcon name="trash-2" size={16} color={theme.accentDanger} />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.itemBody, { color: theme.textSecondary }]}>{item.content}</Text>
              </View>
            </View>
          </View>
        )}
        ListEmptyComponent={<Text style={[styles.emptyText, { color: theme.textMuted }]}>No notes saved yet.</Text>}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );

  const renderTasksView = () => (
    <View style={styles.subViewContainer}>
      <View style={styles.subHeader}>
        <TouchableOpacity
          onPress={() => setActiveSubView('hub')}
          style={styles.backBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <AppIcon name="arrow-left" size={22} color={theme.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.subTitle, { color: theme.textPrimary }]}>Tasks & To-Dos</Text>
      </View>

      <View style={[styles.inputCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
        <TextInput
          style={[styles.input, { color: theme.textPrimary, backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}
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
          <Text style={[styles.actionBtnText, { color: theme.primaryActionText }]}>Add Priority Task</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={tasks}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[styles.itemCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
            onPress={() => useTasksStore.getState().toggleComplete(item.id)}
            activeOpacity={0.7}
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
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>
                  <TouchableOpacity
                    onPress={() => useTasksStore.getState().deleteTask(item.id)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <AppIcon name="trash-2" size={16} color={theme.accentDanger} />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.taskMeta, { color: theme.accentPrimary }]}>
                  {item.priority.toUpperCase()} {item.dueDate ? `• Due ${item.dueDate}` : ''}
                </Text>
              </View>
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={<Text style={[styles.emptyText, { color: theme.textMuted }]}>No tasks added yet.</Text>}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="AI Skills Hub"
        subtitle="Available assistant tools and actions"
        onBack={onBack}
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
  subViewContainer: { flex: 1, padding: 16 },
  subHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  backBtn: { padding: 4 },
  subTitle: { fontSize: 20, fontWeight: '700' },
  inputCard: {
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
    marginBottom: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  input: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  inputArea: {
    fontSize: 13,
    minHeight: 60,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  actionBtn: { padding: 12, borderRadius: 16, alignItems: 'center', marginTop: 10 },
  actionBtnText: { fontWeight: '700', fontSize: 13 },
  itemCard: {
    padding: 14,
    borderRadius: 22,
    borderWidth: 1,
    marginBottom: 10,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  cardInner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  cardDetails: {
    flex: 1,
  },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  itemTitle: { fontSize: 15, fontWeight: '600', flex: 1, marginRight: 8 },
  itemBody: { fontSize: 13, lineHeight: 18 },
  taskMeta: { fontSize: 11, fontWeight: '700', marginTop: 4 },
  emptyText: { textAlign: 'center', marginTop: 32, fontSize: 13 },
});
