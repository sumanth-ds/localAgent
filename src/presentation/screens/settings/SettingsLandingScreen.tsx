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

export const SettingsLandingScreen: React.FC<SettingsLandingScreenProps> = ({
  onSelectCategory,
  onBack,
}) => {
  const theme = useTheme();
  const modelStatus = useLLMHealthStore((s) => s.modelStatus);
  const isHealthy = modelStatus === 'Ready' || modelStatus === 'Unavailable';

  const settingCards: SettingCardItem[] = [
    {
      key: 'llm-model',
      icon: 'cpu',
      title: 'AI Model',
      description: 'Choose or manage the on-device model',
    },
    {
      key: 'skills-hub',
      icon: 'apps',
      title: 'Skills',
      description: 'Notes, reminders, files, translation & more',
    },
    {
      key: 'model-health',
      icon: 'activity',
      title: 'Model Status',
      description: 'Check model health and response speed',
      badge: isHealthy ? 'healthy' : undefined,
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
    {
      key: 'general',
      icon: 'mic',
      title: 'Voice',
      description: 'Wake word, voice style and spoken replies',
    },
    {
      key: 'privacy-security',
      icon: 'shield',
      title: 'Privacy & Data',
      description: 'Control your data and permissions',
    },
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
  ];

  if (diagnosticsEnabled) {
    settingCards.push({
      key: 'debug-tools',
      icon: 'activity',
      title: 'Tool Diagnostics',
      description: 'Registry health, execution errors, and attachment state',
    });
  }

  // Unified icon styling across all cards matching theme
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

        {/* Individual Setting Cards */}
        <View style={styles.cardsContainer}>
          {settingCards.map((item) => (
            <TouchableOpacity
              key={item.key}
              style={[
                styles.card,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.border,
                },
              ]}
              onPress={() => onSelectCategory(item.key)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}: ${item.description}`}
            >
              {/* Icon Container */}
              <View
                style={[
                  styles.iconBadge,
                  {
                    backgroundColor: theme.activeTabBg,
                  },
                ]}
              >
                <AppIcon
                  name={item.icon}
                  size={20}
                  color={theme.accentPrimary}
                  strokeWidth={2}
                />
              </View>

              {/* Title & Description */}
              <View style={styles.cardTextContent}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  {item.title}
                </Text>
                <Text
                  style={[styles.cardDescription, { color: theme.textSecondary }]}
                  numberOfLines={1}
                >
                  {item.description}
                </Text>
              </View>

              {/* Right Side: Status Badge & Chevron */}
              <View style={styles.cardRightContainer}>
                {item.badge === 'healthy' && (
                  <View style={[styles.healthyBadge, { backgroundColor: theme.isDark ? 'rgba(16, 185, 129, 0.12)' : '#DCFCE7' }]}>
                    <AppIcon name="check" size={10} color="#10B981" strokeWidth={2.5} />
                    <Text style={styles.healthyBadgeText}>Healthy</Text>
                  </View>
                )}
                <AppIcon name="chevron-right" size={18} color={theme.textMuted} strokeWidth={2} />
              </View>
            </TouchableOpacity>
          ))}
        </View>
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
  cardsContainer: {
    paddingTop: DesignTokens.spacing.xs,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: DesignTokens.spacing.md,
    paddingHorizontal: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    marginBottom: DesignTokens.spacing.md,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: DesignTokens.spacing.md,
  },
  cardTextContent: {
    flex: 1,
    justifyContent: 'center',
    marginRight: DesignTokens.spacing.sm,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
    marginBottom: 3,
  },
  cardDescription: {
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 16,
  },
  cardRightContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.sm,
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
