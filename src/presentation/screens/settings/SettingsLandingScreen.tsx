import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme, DesignTokens } from '../../../constants/DesignTokens';
import { type IconName } from '../../components/AppIcon';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';

export type SettingsCategoryKey =
  | 'general' | 'llm-model' | 'model-health' | 'skills-hub' | 'performance'
  | 'appearance' | 'privacy-security' | 'app-permissions' | 'storage' | 'about' | 'memory';

interface SettingsLandingScreenProps {
  onSelectCategory: (category: SettingsCategoryKey) => void;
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
      { key: 'llm-model', icon: 'cpu', title: 'AI model', description: 'Choose or manage the on-device model' },
      { key: 'skills-hub', icon: 'apps', title: 'Skills', description: 'Notes, reminders, files, translation and more' },
      { key: 'model-health', icon: 'activity', title: 'Model status', description: 'Check model health and response speed' },
      { key: 'general', icon: 'mic', title: 'Voice', description: 'Wake word and spoken replies' },
    ],
  },
  {
    title: 'Privacy & data',
    items: [
      { key: 'privacy-security', icon: 'shield', title: 'Privacy', description: 'Review data use and privacy activity' },
      { key: 'app-permissions', icon: 'shield', title: 'App permissions', description: 'Choose which actions need your approval' },
      { key: 'memory', icon: 'database', title: 'Saved memory', description: 'Review or remove facts saved by the assistant' },
      { key: 'storage', icon: 'hard-drive', title: 'Storage', description: 'Manage models and saved conversations' },
    ],
  },
  {
    title: 'Preferences',
    items: [
      { key: 'appearance', icon: 'palette', title: 'Appearance', description: 'Choose light or dark mode' },
      { key: 'performance', icon: 'zap', title: 'Performance', description: 'Adjust speed and device resource use' },
      { key: 'about', icon: 'info', title: 'About', description: 'App version and licenses' },
    ],
  },
];

export const SettingsLandingScreen: React.FC<SettingsLandingScreenProps> = ({ onSelectCategory }) => {
  const theme = useTheme();

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <SettingsHeader title="Settings" subtitle="Manage your assistant, privacy, and preferences" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {GROUPS.map((group) => (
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
