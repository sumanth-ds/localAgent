import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme, Typography, DesignTokens } from '../../../constants/DesignTokens';
import { AppIcon, type IconName } from '../../components/AppIcon';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';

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
          <View key={group.title} style={styles.groupContainer}>
            <Text style={[styles.groupTitle, { color: theme.textSecondary }]}>{group.title}</Text>
            <View>
              {group.items.map((item, index) => (
                <TouchableOpacity
                  key={item.key}
                  style={[styles.itemRow, index < group.items.length - 1 && { borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth }]}
                  onPress={() => onSelectCategory(item.key)}
                  activeOpacity={0.65}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.title}. ${item.description}`}
                >
                  <View style={styles.iconBox}>
                    <AppIcon name={item.icon} size={19} color={theme.textSecondary} strokeWidth={1.8} />
                  </View>
                  <View style={styles.textCol}>
                    <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>{item.title}</Text>
                    <Text style={[styles.itemSub, { color: theme.textSecondary }]} numberOfLines={2}>{item.description}</Text>
                  </View>
                  <Text style={[styles.chevron, { color: theme.textMuted }]}>›</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: DesignTokens.spacing.lg, paddingTop: DesignTokens.spacing.md, paddingBottom: 110 },
  groupContainer: { marginBottom: DesignTokens.spacing.lg },
  groupTitle: { ...Typography.sectionTitle, marginBottom: DesignTokens.spacing.xs },
  itemRow: { flexDirection: 'row', alignItems: 'center', minHeight: 68, paddingVertical: DesignTokens.spacing.sm },
  iconBox: { width: 36, height: 40, alignItems: 'flex-start', justifyContent: 'center', marginRight: DesignTokens.spacing.sm },
  textCol: { flex: 1, paddingRight: DesignTokens.spacing.sm },
  itemTitle: { ...Typography.bodyMedium, fontSize: 15 },
  itemSub: { ...Typography.secondary, fontSize: 13, lineHeight: 18, marginTop: 1 },
  chevron: { fontSize: 21, fontWeight: '500', marginLeft: 6 },
});
