import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  BackHandler,
  Platform,
} from 'react-native';
import { useTheme } from '../../../constants/DesignTokens';
import { AppIcon } from '../../components/AppIcon';
import { SettingsHeader } from '../settings/SettingsHeader';
import { SettingsScrollView } from '../settings/SettingsScrollView';
import { SkillRegistry } from '../../../engine/skills/SkillRegistry';
import { useNotesStore } from '../../../state/useNotesStore';
import { useTasksStore } from '../../../state/useTasksStore';
import { useRemindersStore } from '../../../state/useRemindersStore';
import { useMemoryStore } from '../../../state/useMemoryStore';
import type { AgentSkill, SkillId } from '../../../types/skills';

// Modular Subviews & Components
import {
  type SkillSubGroupId,
  type SkillSubGroup,
  type SkillsActiveView,
  SKILL_CATEGORY_META,
} from './types';
import { SkillCardRow } from './components/SkillCardRow';
import { SkillCategoryGroup } from './components/SkillCategoryGroup';
import { SkillDetailModal } from './components/SkillDetailModal';
import { NotesSkillView } from './views/NotesSkillView';
import { TasksSkillView } from './views/TasksSkillView';
import { RemindersSkillView } from './views/RemindersSkillView';
import { CalculatorSkillView } from './views/CalculatorSkillView';
import { MemorySkillView } from './views/MemorySkillView';

interface SkillsHubScreenProps {
  onBack?: () => void;
  onExecutePrompt?: (prompt: string) => void;
}

const CATEGORY_ORDER: SkillSubGroupId[] = [
  'productivity',
  'organization',
  'communication',
  'intelligence',
  'device',
  'utility',
];

export const SkillsHubScreen: React.FC<SkillsHubScreenProps> = ({ onBack, onExecutePrompt }) => {
  const theme = useTheme();
  const registry = SkillRegistry.getInstance();
  const allSkills = registry.getAllSkills();

  // Store telemetry badges
  const notes = useNotesStore((s) => s.notes);
  const tasks = useTasksStore((s) => s.tasks);
  const reminders = useRemindersStore((s) => s.reminders);
  const memories = useMemoryStore((s) => s.memories);

  // Screen and modal states
  const [activeSubView, setActiveSubView] = useState<SkillsActiveView>('hub');
  const [selectedSkillForModal, setSelectedSkillForModal] = useState<AgentSkill | null>(null);
  // Search and filter removed as requested

  // Handle hardware back button
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selectedSkillForModal) {
        setSelectedSkillForModal(null);
        return true;
      }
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
  }, [activeSubView, selectedSkillForModal, onBack]);

  // Compute skill badges
  const getBadgeForSkill = (id: SkillId): string => {
    switch (id) {
      case 'notes':
        return notes.length > 0 ? `${notes.length} saved` : 'Ready';
      case 'tasks': {
        const pending = tasks.filter((t) => !t.isCompleted).length;
        return pending > 0 ? `${pending} pending` : 'Ready';
      }
      case 'reminders':
        return reminders.length > 0 ? `${reminders.length} scheduled` : 'Ready';
      case 'personal_memory':
        return memories.length > 0 ? `${memories.length} facts` : 'Ready';
      case 'calculator':
        return 'Instant';
      default:
        return 'Ready';
    }
  };

  // Group skills into sub-groups
  const groupedSkills = useMemo(() => {
    const groups: SkillSubGroup[] = [];

    for (const catId of CATEGORY_ORDER) {
      const meta = SKILL_CATEGORY_META[catId];
      const skillsInGroup = allSkills.filter((s) => s.category === catId);

      if (skillsInGroup.length > 0) {
        groups.push({
          id: catId,
          title: meta.title,
          subtitle: meta.subtitle,
          icon: meta.icon,
          skills: skillsInGroup,
        });
      }
    }

    return groups;
  }, [allSkills]);

  // Handle clicking a skill row
  const handleSkillPress = (skill: AgentSkill) => {
    switch (skill.id) {
      case 'notes':
        setActiveSubView('notes');
        break;
      case 'tasks':
        setActiveSubView('tasks');
        break;
      case 'reminders':
        setActiveSubView('reminders');
        break;
      case 'calculator':
        setActiveSubView('calculator');
        break;
      case 'personal_memory':
        setActiveSubView('memory');
        break;
      default:
        // Opens the interactive Skill Detail & Action Runner modal
        setSelectedSkillForModal(skill);
        break;
    }
  };

  // Switch to dedicated workspace from modal
  const handleOpenWorkspaceFromModal = (skillId: string) => {
    switch (skillId) {
      case 'notes':
        setActiveSubView('notes');
        break;
      case 'tasks':
        setActiveSubView('tasks');
        break;
      case 'reminders':
        setActiveSubView('reminders');
        break;
      case 'calculator':
        setActiveSubView('calculator');
        break;
      case 'personal_memory':
        setActiveSubView('memory');
        break;
    }
  };

  // Render the hub with sub-groups
  const renderHub = () => (
    <SettingsScrollView showsVerticalScrollIndicator={false}>
      {/* Render Sub-Groups */}
      {groupedSkills.length > 0 ? (
        groupedSkills.map((group) => (
          <SkillCategoryGroup key={group.id} group={group}>
            {group.skills.map((skill, index) => (
              <SkillCardRow
                key={skill.id}
                skill={skill}
                badgeText={getBadgeForSkill(skill.id)}
                isLast={index === group.skills.length - 1}
                onPress={() => handleSkillPress(skill)}
                onInfoPress={() => setSelectedSkillForModal(skill)}
              />
            ))}
          </SkillCategoryGroup>
        ))
      ) : (
        <View style={styles.emptyState}>
          <AppIcon name="apps" size={40} color={theme.textMuted} />
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>No skills found</Text>
          <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
            No offline skills currently loaded.
          </Text>
        </View>
      )}
    </SettingsScrollView>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {activeSubView === 'hub' && (
        <>
          <SettingsHeader
            title="AI Skills Hub"
            subtitle="Explore and launch modular on-device assistant skills"
            onBack={onBack}
          />
          {renderHub()}
        </>
      )}

      {activeSubView === 'notes' && (
        <NotesSkillView
          onBack={() => setActiveSubView('hub')}
          onOpenDetails={() => {
            const skill = registry.getSkill('notes');
            if (skill) setSelectedSkillForModal(skill);
          }}
        />
      )}

      {activeSubView === 'tasks' && (
        <TasksSkillView
          onBack={() => setActiveSubView('hub')}
          onOpenDetails={() => {
            const skill = registry.getSkill('tasks');
            if (skill) setSelectedSkillForModal(skill);
          }}
        />
      )}

      {activeSubView === 'reminders' && (
        <RemindersSkillView
          onBack={() => setActiveSubView('hub')}
          onOpenDetails={() => {
            const skill = registry.getSkill('reminders');
            if (skill) setSelectedSkillForModal(skill);
          }}
        />
      )}

      {activeSubView === 'calculator' && (
        <CalculatorSkillView
          onBack={() => setActiveSubView('hub')}
          onOpenDetails={() => {
            const skill = registry.getSkill('calculator');
            if (skill) setSelectedSkillForModal(skill);
          }}
        />
      )}

      {activeSubView === 'memory' && (
        <MemorySkillView
          onBack={() => setActiveSubView('hub')}
          onOpenDetails={() => {
            const skill = registry.getSkill('personal_memory');
            if (skill) setSelectedSkillForModal(skill);
          }}
        />
      )}

      {/* Modular Detail & Quick-Action Modal for ANY Skill */}
      <SkillDetailModal
        visible={selectedSkillForModal !== null}
        skill={selectedSkillForModal}
        onClose={() => setSelectedSkillForModal(null)}
        onOpenWorkspace={handleOpenWorkspaceFromModal}
        onExecutePrompt={onExecutePrompt}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
    marginTop: 4,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  filterChipScroll: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 8,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 260,
  },
});
