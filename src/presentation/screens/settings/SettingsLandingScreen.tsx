import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useTheme, Typography, DesignTokens } from '../../../constants/DesignTokens';
import { AppIcon, type IconName } from '../../components/AppIcon';
import { ScreenHeader } from '../../components/ScreenHeader';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { usePrivacyAuditStore } from '../../../state/usePrivacyAuditStore';

export type SettingsCategoryKey =
  | 'general'
  | 'llm-model'
  | 'model-health'
  | 'skills-hub'
  | 'performance'
  | 'appearance'
  | 'privacy-security'
  | 'app-permissions'
  | 'storage'
  | 'about'
  | 'memory';

interface SettingsLandingScreenProps {
  onSelectCategory: (category: SettingsCategoryKey) => void;
}

interface CategoryItem {
  key: SettingsCategoryKey;
  icon: IconName;
  title: string;
  description: string;
  badge?: string;
  badgeColor?: string;
}

interface SettingsGroup {
  title: string;
  items: CategoryItem[];
}

export const SettingsLandingScreen: React.FC<SettingsLandingScreenProps> = ({
  onSelectCategory,
}) => {
  const theme = useTheme();
  const { modelStatus, activeModelName, healthCheckPassed } = useLLMHealthStore();
  const totalBytesEgress = usePrivacyAuditStore((s) => s.totalBytesEgress);

  const groups: SettingsGroup[] = [
    {
      title: 'AI & Intelligence',
      items: [
        {
          key: 'llm-model',
          icon: 'cpu',
          title: 'Model Management',
          description: `${activeModelName.split(' ')[0]} GGUF • Local weights`,
          badge: modelStatus === 'Ready' ? 'AI READY' : modelStatus.toUpperCase(),
          badgeColor: modelStatus === 'Ready' ? theme.accentSecondary : theme.accentWarning,
        },
        {
          key: 'skills-hub',
          icon: 'apps',
          title: '14 Integrated Skills',
          description: 'Notes, Tasks, Reminders, Calculator, Calendar & Tools',
          badge: '14 READY',
          badgeColor: theme.accentPrimary,
        },
        {
          key: 'model-health',
          icon: 'activity',
          title: 'Diagnostics & Benchmark',
          description: 'Latency, RAM usage, and verification tests',
          badge: healthCheckPassed ? 'HEALTHY' : 'READY',
          badgeColor: theme.accentSecondary,
        },
      ],
    },
    {
      title: 'Voice & Interaction',
      items: [
        {
          key: 'general',
          icon: 'mic',
          title: 'Voice & Wake Word',
          description: '"Hey Agent" keyword spotter, TTS speech speed & tone',
        },
      ],
    },
    {
      title: 'Privacy & Security',
      items: [
        {
          key: 'privacy-security',
          icon: 'shield',
          title: 'Privacy & Security',
          description: 'Zero cloud egress verification, audit logs & tiers',
          badge: `${totalBytesEgress} B EGRESS`,
          badgeColor: theme.accentSecondary,
        },
        {
          key: 'app-permissions',
          icon: 'shield',
          title: 'App Permissions & Autonomy',
          description: 'Full permission, confirmation prompts, or block per app',
          badge: 'CONTROLS',
          badgeColor: theme.accentPrimary,
        },
        {
          key: 'memory',
          icon: 'database',
          title: 'Memory Vault',
          description: 'Declarative facts remembered locally by the assistant',
        },
      ],
    },
    {
      title: 'Device & Preferences',
      items: [
        {
          key: 'appearance',
          icon: 'palette',
          title: 'Appearance',
          description: 'Dark / Light theme, interface contrast',
          badge: theme.isDark ? 'DARK' : 'LIGHT',
        },
        {
          key: 'performance',
          icon: 'zap',
          title: 'Performance & Hardware',
          description: 'ARM threadpool configuration & thermal throttling',
        },
        {
          key: 'storage',
          icon: 'hard-drive',
          title: 'Storage & Data',
          description: 'Model GGUF files, cache & conversation storage',
        },
        {
          key: 'about',
          icon: 'info',
          title: 'About',
          description: 'Version 1.0.0, open-source licenses & architecture',
        },
      ],
    },
  ];

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="Settings"
        subtitle="Manage private runtime and device preferences"
        showPrivacyBadge={true}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {groups.map((group, gIdx) => (
          <View key={gIdx} style={styles.groupContainer}>
            <Text style={[styles.groupTitle, { color: theme.textSecondary }]}>
              {group.title}
            </Text>

            <View
              style={[
                styles.groupCard,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.cardBorder,
                },
              ]}
            >
              {group.items.map((item, iIdx) => {
                const isLast = iIdx === group.items.length - 1;
                return (
                  <TouchableOpacity
                    key={item.key}
                    style={[
                      styles.itemRow,
                      !isLast && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: theme.border,
                      },
                    ]}
                    onPress={() => onSelectCategory(item.key)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={item.title}
                  >
                    <View
                      style={[
                        styles.iconBox,
                        { backgroundColor: theme.surfaceElevated },
                      ]}
                    >
                      <AppIcon
                        name={item.icon}
                        size={18}
                        color={theme.accentPrimary}
                        strokeWidth={2}
                      />
                    </View>

                    <View style={styles.textCol}>
                      <View style={styles.titleRow}>
                        <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                          {item.title}
                        </Text>
                        {item.badge && (
                          <View
                            style={[
                              styles.badge,
                              {
                                backgroundColor: item.badgeColor
                                  ? `${item.badgeColor}20`
                                  : theme.activeTabBg,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.badgeText,
                                { color: item.badgeColor || theme.accentPrimary },
                              ]}
                            >
                              {item.badge}
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text
                        style={[styles.itemSub, { color: theme.textSecondary }]}
                        numberOfLines={1}
                      >
                        {item.description}
                      </Text>
                    </View>

                    <Text style={[styles.chevron, { color: theme.textMuted }]}>›</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ))}

        <Text style={[styles.footerText, { color: theme.textMuted }]}>
          Private by design • Local AI inference • 100% Offline
        </Text>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: DesignTokens.spacing.md,
    paddingBottom: 110,
  },
  groupContainer: {
    marginBottom: DesignTokens.spacing.lg,
  },
  groupTitle: {
    ...Typography.smallMeta,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: DesignTokens.spacing.xs + 2,
    marginLeft: 4,
  },
  groupCard: {
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: DesignTokens.spacing.md,
    minHeight: 58,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: DesignTokens.borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: DesignTokens.spacing.md,
  },
  textCol: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  itemTitle: {
    ...Typography.bodyMedium,
    fontSize: 15,
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: DesignTokens.borderRadius.sm,
  },
  badgeText: {
    ...Typography.smallMeta,
    fontSize: 10,
    fontWeight: '700',
  },
  itemSub: {
    ...Typography.smallMeta,
    marginTop: 2,
  },
  chevron: {
    fontSize: 20,
    fontWeight: '600',
    marginLeft: 6,
  },
  footerText: {
    ...Typography.smallMeta,
    textAlign: 'center',
    marginTop: DesignTokens.spacing.sm,
  },
});
