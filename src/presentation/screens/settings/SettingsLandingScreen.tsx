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
  const unifiedIconColor = theme.accentPrimary;
  const unifiedBadgeBg = theme.activeTabBg;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      {/* ── Top Navigation Bar: Clean "← Settings" without rounded icon buttons ── */}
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
              <AppIcon name="back" size={22} color={theme.textPrimary} strokeWidth={2.4} />
            </TouchableOpacity>
          )}
          <Text style={[styles.navTitle, { color: theme.textPrimary }]}>Settings</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Hero Section: Luminous 3D AI Orb + Title & Subtitle on Clean Background ── */}
        <View style={styles.heroSection}>
          <View style={styles.orbContainer}>
            <KVoiceOrb size={106} isStatic={true} />
          </View>

          <Text style={[styles.heroTitle, { color: theme.textPrimary }]}>
            Voice Assistant
          </Text>

          <Text style={[styles.heroSubtitle, { color: theme.textSecondary }]}>
            Manage your assistant, privacy, and preferences
          </Text>
        </View>

        {/* ── Individual Rounded Setting Cards ── */}
        <View style={styles.cardsContainer}>
          {settingCards.map((item) => (
            <TouchableOpacity
              key={item.key}
              style={[
                styles.card,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.cardBorder,
                },
              ]}
              onPress={() => onSelectCategory(item.key)}
              activeOpacity={0.72}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}: ${item.description}`}
            >
              {/* Circular Icon Container - Unified Accent Color for All */}
              <View
                style={[
                  styles.iconBadge,
                  {
                    backgroundColor: unifiedBadgeBg,
                  },
                ]}
              >
                <AppIcon
                  name={item.icon}
                  size={21}
                  color={unifiedIconColor}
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
                  <View style={styles.healthyBadge}>
                    <AppIcon name="check" size={11} color="#16A34A" strokeWidth={2.8} />
                    <Text style={styles.healthyBadgeText}>Healthy</Text>
                  </View>
                )}
                <AppIcon name="chevron-right" size={19} color={theme.textMuted} />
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
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 8 : 10,
    paddingBottom: 8,
    minHeight: 52,
    zIndex: 10,
  },
  topNavLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitle: {
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 110,
  },
  heroSection: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 8,
    paddingBottom: 22,
  },
  orbContainer: {
    marginVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
  heroSubtitle: {
    fontSize: 14,
    fontWeight: '400',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 20,
    maxWidth: 340,
  },
  cardsContainer: {
    paddingTop: 4,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1,
    marginBottom: 12,
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  cardTextContent: {
    flex: 1,
    justifyContent: 'center',
    marginRight: 8,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 3,
  },
  cardDescription: {
    fontSize: 12.5,
    fontWeight: '400',
    lineHeight: 17,
  },
  cardRightContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  healthyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  healthyBadgeText: {
    color: '#16A34A',
    fontSize: 12,
    fontWeight: '700',
  },
});
