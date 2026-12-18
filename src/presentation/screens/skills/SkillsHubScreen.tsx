import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  BackHandler,
} from 'react-native';
import { useTheme } from '../../../shared/theme';
import { AnimatedStackView } from '../../../shared/ui';
import { triggerHaptic } from '../../../shared/utils/haptics';
import { AppIcon } from '../../components/AppIcon';
import { SettingsHeader } from '../settings/SettingsHeader';
import { SettingsScrollView } from '../settings/SettingsScrollView';
import { SkillRegistry } from '../../../engine/skills/SkillRegistry';
import { useNotesStore } from '../../../state/useNotesStore';
import { useRemindersStore } from '../../../state/useRemindersStore';
import { useCalendarStore } from '../../../state/useCalendarStore';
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
import { RemindersSkillView } from './views/RemindersSkillView';
import { CalendarSkillView } from './views/CalendarSkillView';
import { CalculatorSkillView } from './views/CalculatorSkillView';
import { TranslationSkillView } from './views/TranslationSkillView';
import { MemorySkillView } from './views/MemorySkillView';
import { ContactsToolView } from './views/ContactsToolView';
import { FileSearchToolView } from './views/FileSearchToolView';
import { DocumentSummaryToolView } from './views/DocumentSummaryToolView';
import { WritingStudioToolView } from './views/WritingStudioToolView';
import { DeviceControlsToolView } from './views/DeviceControlsToolView';
import { NotificationsToolView } from './views/NotificationsToolView';
import { PhoneDialerToolView } from './views/PhoneDialerToolView';
import { SmsComposerToolView } from './views/SmsComposerToolView';
import { WhatsAppToolView } from './views/WhatsAppToolView';
import { EmailComposerToolView } from './views/EmailComposerToolView';
import { AutomationRunnerToolView } from './views/AutomationRunnerToolView';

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
  const reminders = useRemindersStore((s) => s.reminders);
  const calendarEvents = useCalendarStore((s) => s.events);
  const memories = useMemoryStore((s) => s.memories);

  // Screen and modal states
  const [activeSubView, setActiveSubView] = useState<SkillsActiveView>('hub');
  const [navDirection, setNavDirection] = useState<'forward' | 'back'>('forward');
  const [selectedSkillForModal, setSelectedSkillForModal] = useState<AgentSkill | null>(null);

  const navigateToSubView = (view: SkillsActiveView) => {
    triggerHaptic(view === 'hub' ? 'light' : 'selection');
    setNavDirection(view === 'hub' ? 'back' : 'forward');
    setActiveSubView(view);
  };

  // Handle hardware back button
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selectedSkillForModal) {
        setSelectedSkillForModal(null);
        return true;
      }
      if (activeSubView !== 'hub') {
        navigateToSubView('hub');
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
      case 'reminders':
        return reminders.length > 0 ? `${reminders.length} scheduled` : 'Ready';
      case 'calendar':
        return calendarEvents.length > 0 ? `${calendarEvents.length} events` : 'Ready';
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

  const resolveWorkspaceForSkill = (skillId: string): SkillsActiveView | null => {
    switch (skillId) {
      case 'personal_memory':
        return 'memory';
      case 'notes':
      case 'reminders':
      case 'calendar':
      case 'calculator':
      case 'translation':
      case 'contacts':
      case 'file_search':
      case 'document_summary':
      case 'writing_assistant':
      case 'device_commands':
      case 'notifications':
      case 'phone':
      case 'sms':
      case 'whatsapp':
      case 'email':
      case 'agent_orchestrator':
        return skillId;
      default:
        return null;
    }
  };

  // Handle clicking a tool row
  const handleSkillPress = (skill: AgentSkill) => {
    const view = resolveWorkspaceForSkill(skill.id);
    if (view) {
      navigateToSubView(view);
      return;
    }
    triggerHaptic('light');
    setSelectedSkillForModal(skill);
  };

  // Switch to dedicated workspace from modal
  const handleOpenWorkspaceFromModal = (skillId: string) => {
    const view = resolveWorkspaceForSkill(skillId);
    if (view) {
      navigateToSubView(view);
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
      <AnimatedStackView transitionKey={activeSubView} direction={navDirection}>
        {activeSubView === 'hub' && (
          <>
            <SettingsHeader
              title="Tools"
              subtitle="Explore and launch on-device tools & mini-apps"
              onBack={onBack}
            />
            {renderHub()}
          </>
        )}

        {activeSubView === 'notes' && (
          <NotesSkillView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('notes');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'reminders' && (
          <RemindersSkillView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('reminders');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'calendar' && (
          <CalendarSkillView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('calendar');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'calculator' && (
          <CalculatorSkillView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('calculator');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'translation' && (
          <TranslationSkillView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('translation');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'memory' && (
          <MemorySkillView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('personal_memory');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'contacts' && (
          <ContactsToolView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('contacts');
              if (skill) setSelectedSkillForModal(skill);
            }}
            onExecutePrompt={onExecutePrompt}
          />
        )}

        {activeSubView === 'file_search' && (
          <FileSearchToolView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('file_search');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'document_summary' && (
          <DocumentSummaryToolView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('document_summary');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'writing_assistant' && (
          <WritingStudioToolView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('writing_assistant');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'device_commands' && (
          <DeviceControlsToolView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('device_commands');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'notifications' && (
          <NotificationsToolView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('notifications');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'phone' && (
          <PhoneDialerToolView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('phone');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'sms' && (
          <SmsComposerToolView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('sms');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'whatsapp' && (
          <WhatsAppToolView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('whatsapp');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'email' && (
          <EmailComposerToolView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('email');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}

        {activeSubView === 'agent_orchestrator' && (
          <AutomationRunnerToolView
            onBack={() => navigateToSubView('hub')}
            onOpenDetails={() => {
              const skill = registry.getSkill('agent_orchestrator');
              if (skill) setSelectedSkillForModal(skill);
            }}
          />
        )}
      </AnimatedStackView>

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
