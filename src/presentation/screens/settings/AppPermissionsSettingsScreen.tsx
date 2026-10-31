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
import { SettingsRow, SettingsSection } from './SettingsList';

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
        title="Action permissions"
        subtitle="Choose what the assistant may do"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <SettingsSection title="Apps and actions">
          {APPS.map((item, index) => (
            <SettingsRow
              key={item.id}
              icon={item.icon}
              title={item.title}
              description={item.description}
              footer={renderSegment(item.id, appPermissions[item.id] ?? 'FULL')}
              last={index === APPS.length - 1}
            />
          ))}
        </SettingsSection>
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
  segmentedContainer: {
    flexDirection: 'row',
    borderRadius: DesignTokens.borderRadius.md,
    padding: 3,
    marginTop: 6,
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
