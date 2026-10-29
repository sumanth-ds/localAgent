import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useTheme } from '../../../constants/DesignTokens';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { usePrivacyAuditStore } from '../../../state/usePrivacyAuditStore';

export type SettingsCategoryKey =
  | 'general'
  | 'llm-model'
  | 'model-health'
  | 'performance'
  | 'appearance'
  | 'privacy-security'
  | 'storage'
  | 'about'
  | 'memory';

interface SettingsLandingScreenProps {
  onSelectCategory: (category: SettingsCategoryKey) => void;
}

interface CategoryItem {
  key: SettingsCategoryKey;
  icon: string;
  title: string;
  description: string;
  badge?: string;
  badgeColor?: string;
}

export const SettingsLandingScreen: React.FC<SettingsLandingScreenProps> = ({
  onSelectCategory,
}) => {
  const theme = useTheme();
  const { modelStatus, activeModelName, healthCheckPassed } = useLLMHealthStore();
  const totalBytesEgress = usePrivacyAuditStore((s) => s.totalBytesEgress);

  const categories: CategoryItem[] = [
    {
      key: 'model-health',
      icon: '🩺',
      title: 'Model Health & Status',
      description: 'Latency, RAM safeguards, health checks & diagnostics',
      badge: healthCheckPassed ? 'HEALTHY' : 'READY',
      badgeColor: theme.accentSecondary,
    },
    {
      key: 'llm-model',
      icon: '📦',
      title: 'LLM Model Engine',
      description: `${activeModelName.split(' ')[0]} GGUF • Quantized on-device weights`,
      badge: modelStatus.toUpperCase(),
      badgeColor: modelStatus === 'Ready' ? theme.accentSecondary : theme.accentWarning,
    },
    {
      key: 'general',
      icon: '⚙️',
      title: 'General',
      description: 'Voice feedback, hands-free wake word & core behavior',
    },
    {
      key: 'performance',
      icon: '⚡',
      title: 'Performance',
      description: 'Hardware tier, ARM CPU core allocation & throttling',
    },
    {
      key: 'appearance',
      icon: '🎨',
      title: 'Appearance',
      description: 'OLED Dark mode, high-contrast light mode & previews',
      badge: theme.isDark ? 'DARK' : 'LIGHT',
    },
    {
      key: 'privacy-security',
      icon: '🛡️',
      title: 'Privacy & Security',
      description: 'Tool confirmation tiers, biometric gate & audit logs',
      badge: `${totalBytesEgress} B EGRESS`,
      badgeColor: theme.accentSecondary,
    },
    {
      key: 'memory',
      icon: '🧠',
      title: 'Memory Vault',
      description: 'Search, review and edit declarative offline facts',
    },
    {
      key: 'storage',
      icon: '💾',
      title: 'Storage & Cache',
      description: 'Model GGUFs, SQLite database and temporary cache',
    },
    {
      key: 'about',
      icon: 'ℹ️',
      title: 'About',
      description: 'System specifications, licenses and security manifest',
    },
  ];

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.background }]}
      contentContainerStyle={styles.content}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>Settings</Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>
          Manage local runtime, hardware resources & privacy
        </Text>
      </View>

      <View style={styles.cardList}>
        {categories.map((item) => (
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
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${item.title}: ${item.description}`}
          >
            <View style={[styles.iconBox, { backgroundColor: theme.surfaceElevated }]}>
              <Text style={styles.icon}>{item.icon}</Text>
            </View>

            <View style={styles.textContainer}>
              <View style={styles.titleRow}>
                <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>{item.title}</Text>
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
              <Text style={[styles.itemDesc, { color: theme.textSecondary }]} numberOfLines={2}>
                {item.description}
              </Text>
            </View>

            <Text style={[styles.chevron, { color: theme.textMuted }]}>›</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={[styles.footerText, { color: theme.textMuted }]}>
        Local Private AI Voice Assistant • Offline-Default Architecture
      </Text>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 110,
  },
  header: {
    marginBottom: 18,
    marginTop: 4,
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 4,
  },
  cardList: {
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  icon: {
    fontSize: 22,
  },
  textContainer: {
    flex: 1,
    marginRight: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 3,
  },
  itemTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  itemDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  chevron: {
    fontSize: 22,
    fontWeight: '700',
    marginLeft: 4,
  },
  footerText: {
    textAlign: 'center',
    fontSize: 12,
    marginTop: 24,
  },
});
