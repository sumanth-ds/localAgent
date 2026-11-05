import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { useTheme, DesignTokens } from '../../../constants/DesignTokens';
import { AppIcon, type IconName } from '../../components/AppIcon';
import { KVoiceOrb } from '../../components/KVoiceOrb';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsRow, SettingsSection } from './SettingsList';
import { diagnosticsEnabled } from '../../../config/featureFlags';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';

export type SettingsCategoryKey =
  | 'general'
  | 'speech-settings'
  | 'speech-models'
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
  const isHealthy = modelStatus === 'Ready' || modelStatus === 'Unavailable';

  const settingGroups: SettingsGroup[] = [
    {
      id: 'ai-group',
      title: 'AI & Intelligence',
      items: [
        {
          key: 'llm-model',
          icon: 'cpu',
          title: 'AI Model',
          description: 'Choose or manage the on-device model',
        },
        {
          key: 'skills-hub',
          icon: 'apps',
          title: 'Skills Hub',
          description: 'Notes, tasks, reminders, files, translation & more',
        },
        {
          key: 'model-health',
          icon: 'activity',
          title: 'Model Status',
          description: 'Check model health and response speed',
          badge: isHealthy ? 'healthy' : undefined,
        },
      ],
    },
    {
      id: 'voice-group',
      title: 'Voice & Speech',
      items: [
        {
          key: 'general',
          icon: 'mic',
          title: 'Voice Preferences',
          description: 'Wake word, voice style and spoken replies',
        },
        {
          key: 'speech-settings',
          icon: 'sliders',
          title: 'Speech Recognition',
          description: 'Engine (Android / Sherpa), language & offline mode',
        },
        {
          key: 'speech-models',
          icon: 'hard-drive',
          title: 'Speech Models',
          description: 'Download and manage local offline ASR models',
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
          title: 'Privacy & Data',
          description: 'Control your data, permissions and memory vault',
        },
      ],
    },
    {
      id: 'system-group',
      title: 'System & Preferences',
      items: [
        {
          key: 'appearance',
          icon: 'palette',
          title: 'Appearance',
          description: 'Light, dark and theme color',
        },
        {
          key: 'about',
          icon: 'info',
          title: 'About',
          description: 'App version, updates and support',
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
      {/* Top Navigation Bar */}
      <View style={styles.topNavRow}>
        <View style={styles.topNavLeft}>
          {onBack && (
            <TouchableOpacity
              style={styles.backButton}
              onPress={onBack}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <AppIcon name="back" size={22} color={theme.textPrimary} strokeWidth={2.2} />
            </TouchableOpacity>
          )}
          <Text style={[styles.navTitle, { color: theme.textPrimary }]}>Settings</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Section: Minimalist Orb + Title */}
        <View style={styles.heroSection}>
          <View style={styles.orbContainer}>
            <KVoiceOrb size={84} isStatic={true} />
          </View>

          <Text style={[styles.heroTitle, { color: theme.textPrimary }]}>
            Voice Assistant
          </Text>

          <Text style={[styles.heroSubtitle, { color: theme.textSecondary }]}>
            Manage your assistant, privacy, and preferences
          </Text>
        </View>

        {/* Sub-Grouped Settings List */}
        {settingGroups.map((group) => (
          <SettingsSection key={group.id} title={group.title}>
            {group.items.map((item, index) => (
              <SettingsRow
                key={item.key}
                icon={item.icon}
                title={item.title}
                description={item.description}
                onPress={() => onSelectCategory(item.key)}
                right={
                  item.badge === 'healthy' ? (
                    <View
                      style={[
                        styles.healthyBadge,
                        {
                          backgroundColor: theme.isDark
                            ? 'rgba(16, 185, 129, 0.12)'
                            : '#DCFCE7',
                        },
                      ]}
                    >
                      <AppIcon name="check" size={10} color="#10B981" strokeWidth={2.5} />
                      <Text style={styles.healthyBadgeText}>Healthy</Text>
                    </View>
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
  topNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: Platform.OS === 'android' ? DesignTokens.spacing.sm : DesignTokens.spacing.sm + 2,
    paddingBottom: DesignTokens.spacing.sm,
    minHeight: 52,
    zIndex: 10,
  },
  topNavLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.md,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -DesignTokens.spacing.sm,
  },
  navTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  content: {
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.xs,
    paddingBottom: 110,
  },
  heroSection: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: DesignTokens.spacing.sm,
    paddingBottom: DesignTokens.spacing.lg,
  },
  orbContainer: {
    marginVertical: DesignTokens.spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
    marginTop: DesignTokens.spacing.md,
    marginBottom: DesignTokens.spacing.xs,
  },
  heroSubtitle: {
    fontSize: 13,
    fontWeight: '400',
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: DesignTokens.spacing.lg,
    maxWidth: 320,
  },
  healthyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: DesignTokens.spacing.sm,
    paddingVertical: 3,
    borderRadius: 12,
  },
  healthyBadgeText: {
    color: '#10B981',
    fontSize: 11,
    fontWeight: '600',
  },
});
