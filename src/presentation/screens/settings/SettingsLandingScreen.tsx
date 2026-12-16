import React from 'react';
import {
  View,
  Text,
  StyleSheet,
} from 'react-native';
import { useTheme, DesignTokens, SettingsTypography } from '../../../shared/theme';
import { type IconName } from '../../components/AppIcon';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { SettingsStatusBadge } from './components';
import { diagnosticsEnabled } from '../../../config/featureFlags';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useSpeechPreferencesStore } from '../../../state/useSpeechPreferencesStore';

export type SettingsCategoryKey =
  | 'general'
  | 'speech-settings'
  | 'speech-models'
  | 'llm-model'
  | 'hardware-services'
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
  | 'app-update'
  | 'memory'
  | 'audit-log'
  | 'debug-tools'
  | 'network-activity-history';

interface SettingsLandingScreenProps {
  onSelectCategory: (category: SettingsCategoryKey) => void;
  onBack?: () => void;
}

interface SettingCardItem {
  key: SettingsCategoryKey;
  icon: IconName;
  title: string;
  description: string;
  badge?: 'healthy' | string;
}

interface SettingsGroup {
  id: string;
  title: string;
  items: SettingCardItem[];
}

export const SettingsLandingScreen: React.FC<SettingsLandingScreenProps> = ({
  onSelectCategory,
  onBack,
}) => {
  const theme = useTheme();
  const modelStatus = useLLMHealthStore((s) => s.modelStatus);
  const globalOrbEnabled = useSettingsStore((s) => s.globalOrbEnabled);
  const speechLanguage = useSpeechPreferencesStore((s) => s.preferences.language);
  const isHealthy = modelStatus === 'Ready' || modelStatus === 'Unavailable';

  const settingGroups: SettingsGroup[] = [
    {
      id: 'ai-group',
      title: 'AI & Voice',
      items: [
        {
          key: 'llm-model',
          icon: 'cpu',
          title: 'AI Brain',
          description: 'Active AI model, downloads & tuning',
          badge: isHealthy ? 'healthy' : undefined,
        },
        {
          key: 'speech-settings',
          icon: 'mic',
          title: 'Speech & Audio',
          description: 'Voice input, offline speech models & sound cues',
          badge: speechLanguage || 'en-IN',
        },
        {
          key: 'general',
          icon: 'apps',
          title: 'Floating Assistant',
          description: 'Floating orb, dictation mic & permissions',
          badge: globalOrbEnabled ? 'Orb On' : 'Orb Off',
        },
        {
          key: 'skills-hub',
          icon: 'apps',
          title: 'Skills Hub',
          description: '14 offline skills, device automation & tools',
        },
      ],
    },
    {
      id: 'hardware-group',
      title: 'Hardware & System Telemetry',
      items: [
        {
          key: 'hardware-services',
          icon: 'zap',
          title: 'Hardware & Active Services',
          description: 'SoC, GPU/NPU delegates, RAM & live service mapping',
        },
        {
          key: 'storage',
          icon: 'hard-drive',
          title: 'Storage & Memory',
          description: 'Model weights, private vault & device disk space',
        },
      ],
    },
    {
      id: 'privacy-group',
      title: 'Privacy & Security',
      items: [
        {
          key: 'privacy-security',
          icon: 'shield',
          title: 'Privacy & Data Vault',
          description: 'Network air-gap, app lock, permissions, audit log & data shredder',
        },
      ],
    },
    {
      id: 'system-group',
      title: 'Preferences & Device',
      items: [
        {
          key: 'appearance',
          icon: 'palette',
          title: 'Appearance',
          description: 'Color themes, dark mode & layout contrast',
        },
        {
          key: 'about',
          icon: 'info',
          title: 'About Device & App',
          description: 'Version, app updates, hardware specs & offline verification',
        },
      ],
    },
  ];

  if (diagnosticsEnabled) {
    settingGroups.push({
      id: 'debug-group',
      title: 'Developer Diagnostics',
      items: [
        {
          key: 'debug-tools',
          icon: 'activity',
          title: 'Tool Diagnostics',
          description: 'Registry health, execution errors, and attachment state',
        },
      ],
    });
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <SettingsHeader title="Settings" onBack={onBack} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Sub-Grouped Settings List */}
        {settingGroups.map((group) => (
          <SettingsSection key={group.id} title={group.title}>
            {group.items.map((item, index) => (
              <SettingsRow
                key={item.key}
                icon={item.icon}
                title={item.title}
                onPress={() => onSelectCategory(item.key)}
                right={
                  item.badge === 'healthy' ? (
                    <SettingsStatusBadge label="Ready" tone="secondary" showDot />
                  ) : item.badge ? (
                    <Text style={[styles.badgeText, { color: theme.textSecondary }]}>
                      {item.badge}
                    </Text>
                  ) : undefined
                }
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
  root: {
    flex: 1,
  },
  content: {
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.sm,
    paddingBottom: 110,
  },
  badgeText: {
    ...SettingsTypography.rowSubtitle,
    fontWeight: '500',
  },
});
