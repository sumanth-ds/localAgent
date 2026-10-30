import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore, type AppPermissionLevel } from '../../../state/useSettingsStore';
import { useTheme, Typography, DesignTokens } from '../../../constants/DesignTokens';
import { AppIcon, type IconName } from '../../components/AppIcon';
import type { AppTarget } from '../../../types/agentControl';

interface AppPermissionItem {
  id: AppTarget;
  title: string;
  description: string;
  icon: IconName;
  iconBg: string;
}

const APPS: AppPermissionItem[] = [
  {
    id: 'whatsapp',
    title: 'WhatsApp',
    description: 'Send messages and make voice calls',
    icon: 'whatsapp',
    iconBg: '#25D366',
  },
  {
    id: 'phone',
    title: 'Phone Calls',
    description: 'Direct cellular voice calls with hands-free speakerphone',
    icon: 'phone',
    iconBg: '#10B981',
  },
  {
    id: 'sms',
    title: 'Messages (SMS)',
    description: 'Direct SMS sending and text messaging',
    icon: 'message-circle',
    iconBg: '#3B82F6',
  },
  {
    id: 'telegram',
    title: 'Telegram',
    description: 'Compose and dispatch Telegram messages',
    icon: 'telegram',
    iconBg: '#229ED9',
  },
  {
    id: 'youtube',
    title: 'YouTube',
    description: 'Search videos, tutorials, and music tracks',
    icon: 'youtube',
    iconBg: '#FF0000',
  },
  {
    id: 'google',
    title: 'Google & Web',
    description: 'Web queries, weather search, and Google lookup',
    icon: 'search',
    iconBg: '#4285F4',
  },
  {
    id: 'maps',
    title: 'Google Maps',
    description: 'Turn-by-turn navigation and place search',
    icon: 'map-pin',
    iconBg: '#EA4335',
  },
  {
    id: 'system',
    title: 'System & Device',
    description: 'Wi-Fi, Bluetooth, flashlight, battery, and settings',
    icon: 'settings',
    iconBg: '#8B5CF6',
  },
  {
    id: 'music',
    title: 'Music Player',
    description: 'Playback control for local audio and music apps',
    icon: 'music',
    iconBg: '#EC4899',
  },
];

interface AppPermissionsSettingsScreenProps {
  onBack: () => void;
}

export const AppPermissionsSettingsScreen: React.FC<AppPermissionsSettingsScreenProps> = ({
  onBack,
}) => {
  const theme = useTheme();
  const { appPermissions, setAppPermission } = useSettingsStore();

  const renderSegment = (appId: AppTarget, currentLevel: AppPermissionLevel) => {
    const options: { level: AppPermissionLevel; label: string; activeColor: string }[] = [
      { level: 'FULL', label: 'Full', activeColor: '#10B981' },
      { level: 'CONFIRM', label: 'Ask', activeColor: '#F59E0B' },
      { level: 'BLOCKED', label: 'Block', activeColor: '#EF4444' },
    ];

    return (
      <View style={[styles.segmentedContainer, { backgroundColor: theme.surface }]}>
        {options.map((opt) => {
          const isSelected = currentLevel === opt.level;
          return (
            <TouchableOpacity
              key={opt.level}
              style={[
                styles.segmentButton,
                isSelected && {
                  backgroundColor: opt.activeColor,
                  shadowColor: opt.activeColor,
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.3,
                  shadowRadius: 3,
                  elevation: 2,
                },
              ]}
              onPress={() => setAppPermission(appId, opt.level)}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.segmentLabel,
                  {
                    color: isSelected ? '#FFFFFF' : theme.textSecondary,
                    fontWeight: isSelected ? '700' : '500',
                  },
                ]}
              >
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="App Permissions"
        subtitle="Manage autonomy & execution confirmation per app"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Info Legend Banner */}
        <View style={[styles.legendCard, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
          <Text style={[styles.legendTitle, { color: theme.textPrimary }]}>Autonomy Policy</Text>
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: '#10B981' }]} />
            <Text style={[styles.legendText, { color: theme.textSecondary }]}>
              <Text style={{ fontWeight: '700', color: '#10B981' }}>Full:</Text> Executes actions directly without confirmation.
            </Text>
          </View>
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: '#F59E0B' }]} />
            <Text style={[styles.legendText, { color: theme.textSecondary }]}>
              <Text style={{ fontWeight: '700', color: '#F59E0B' }}>Ask:</Text> Prompts you with a confirmation card first.
            </Text>
          </View>
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: '#EF4444' }]} />
            <Text style={[styles.legendText, { color: theme.textSecondary }]}>
              <Text style={{ fontWeight: '700', color: '#EF4444' }}>Block:</Text> Prevents any action from being taken.
            </Text>
          </View>
        </View>

        {/* Apps List */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>INTEGRATED APPLICATIONS</Text>

          {APPS.map((item) => {
            const currentLevel = appPermissions[item.id] ?? 'FULL';
            return (
              <View
                key={item.id}
                style={[
                  styles.appCard,
                  { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
                ]}
              >
                <View style={styles.appHeaderRow}>
                  <View style={[styles.iconWrap, { backgroundColor: item.iconBg }]}>
                    <AppIcon name={item.icon} size={18} color="#FFFFFF" />
                  </View>
                  <View style={styles.appInfo}>
                    <Text style={[styles.appTitle, { color: theme.textPrimary }]}>{item.title}</Text>
                    <Text style={[styles.appDescription, { color: theme.textSecondary }]} numberOfLines={1}>
                      {item.description}
                    </Text>
                  </View>
                </View>

                {renderSegment(item.id, currentLevel)}
              </View>
            );
          })}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: DesignTokens.spacing.md,
  },
  legendCard: {
    borderRadius: DesignTokens.borderRadius.lg,
    padding: DesignTokens.spacing.md,
    borderWidth: 1,
    marginBottom: DesignTokens.spacing.lg,
  },
  legendTitle: {
    ...Typography.secondary,
    fontWeight: '700',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  legendText: {
    ...Typography.secondary,
    flex: 1,
  },
  section: {
    marginBottom: DesignTokens.spacing.md,
  },
  sectionHeader: {
    ...Typography.smallMeta,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: DesignTokens.spacing.sm,
    paddingHorizontal: 4,
  },
  appCard: {
    borderRadius: DesignTokens.borderRadius.lg,
    padding: DesignTokens.spacing.md,
    borderWidth: 1,
    marginBottom: DesignTokens.spacing.sm,
  },
  appHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: DesignTokens.spacing.sm,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: DesignTokens.spacing.sm,
  },
  appInfo: {
    flex: 1,
  },
  appTitle: {
    ...Typography.bodyMedium,
    fontWeight: '700',
  },
  appDescription: {
    ...Typography.secondary,
    marginTop: 2,
  },
  segmentedContainer: {
    flexDirection: 'row',
    borderRadius: DesignTokens.borderRadius.md,
    padding: 3,
    marginTop: 4,
  },
  segmentButton: {
    flex: 1,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: DesignTokens.borderRadius.sm,
  },
  segmentLabel: {
    ...Typography.smallMeta,
    fontSize: 12,
  },
});
