import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme, DesignTokens } from '../../../constants/DesignTokens';
import { type IconName } from '../../components/AppIcon';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { diagnosticsEnabled } from '../../../config/featureFlags';

export type SettingsCategoryKey =
  | 'general'
  | 'llm-model'
  | 'backend-download'
  | 'model-health'
  | 'skills-hub'
  | 'performance'
  | 'appearance'
  | 'privacy-security'
  | 'app-lock'
  | 'app-permissions'
  | 'storage'
  | 'about'
  | 'memory'
  | 'audit-log'
  | 'debug-tools'
  | 'network-activity-history';

interface SettingsLandingScreenProps {
  onSelectCategory: (category: SettingsCategoryKey) => void;
  onBack?: () => void;
}

interface CategoryItem {
  key: SettingsCategoryKey;
  icon: IconName;
  title: string;
  description: string;
}

interface SettingsGroup {
  title: string;
  items: CategoryItem[];
}

const GROUPS: SettingsGroup[] = [
  {
    title: 'Assistant',
    items: [
      { key: 'llm-model', icon: 'cpu', title: 'AI model', description: 'Choose model, check status and diagnostics' },
      { key: 'skills-hub', icon: 'apps', title: 'Skills', description: 'Notes, reminders, files, translation and more' },
      { key: 'general', icon: 'mic', title: 'Voice', description: 'Wake word and spoken replies' },
    ],
  },
  {
    title: 'Privacy & data',
    items: [
      { key: 'privacy-security', icon: 'shield', title: 'Privacy', description: 'Network activity, saved memories, permissions and audit logs' },
    ],
  },
  {
    title: 'Performance & hardware',
    items: [
      { key: 'performance', icon: 'zap', title: 'Performance', description: 'Adjust speed, accelerators, and device resource use' },
      { key: 'appearance', icon: 'palette', title: 'Appearance', description: 'Choose light or dark mode' },
      { key: 'about', icon: 'info', title: 'About', description: 'App version and licenses' },
    ],
  },
];

export const SettingsLandingScreen: React.FC<SettingsLandingScreenProps> = ({ onSelectCategory, onBack }) => {
  const theme = useTheme();
  const groups = diagnosticsEnabled
    ? [...GROUPS, {
        title: 'Development',
        items: [{ key: 'debug-tools' as const, icon: 'activity' as const, title: 'Tool diagnostics', description: 'Registry health, execution errors, and attachment state' }],
      }]
    : GROUPS;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Settings"
        subtitle="Manage your assistant, privacy, and preferences"
        onBack={onBack}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {groups.map((group) => (
          <SettingsSection key={group.title} title={group.title}>
            {group.items.map((item, index) => (
              <SettingsRow
                key={item.key}
                title={item.title}
                description={item.description}
                icon={item.icon}
                onPress={() => onSelectCategory(item.key)}
                last={index === group.items.length - 1}
              />
            ))}
          </SettingsSection>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: DesignTokens.spacing.md, paddingTop: DesignTokens.spacing.md, paddingBottom: 100 },
});
