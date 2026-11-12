import React from 'react';
import { useSettingsStore, type AppPermissionLevel } from '../../../state/useSettingsStore';
import { SettingsTypography } from '../../../constants/DesignTokens';
import { type IconName } from '../../components/AppIcon';
import type { AppTarget } from '../../../types/agentControl';
import { SettingsRow, SettingsSection } from './SettingsList';
import { SettingsPageLayout, SettingsSegmentedControl, type SegmentedOption } from './components';

interface AppPermissionItem {
  id: AppTarget;
  title: string;
  description: string;
  icon: IconName;
}

const APPS: AppPermissionItem[] = [
  {
    id: 'whatsapp',
    title: 'WhatsApp',
    description: 'Send messages and make voice calls',
    icon: 'whatsapp',
  },
  {
    id: 'phone',
    title: 'Phone Calls',
    description: 'Direct cellular voice calls with hands-free speakerphone',
    icon: 'phone',
  },
  {
    id: 'sms',
    title: 'Messages (SMS)',
    description: 'Direct SMS sending and text messaging',
    icon: 'message-circle',
  },
  {
    id: 'telegram',
    title: 'Telegram',
    description: 'Compose and dispatch Telegram messages',
    icon: 'telegram',
  },
  {
    id: 'youtube',
    title: 'YouTube',
    description: 'Search videos, tutorials, and music tracks',
    icon: 'youtube',
  },
  {
    id: 'google',
    title: 'Google & Web',
    description: 'Web queries, weather search, and Google lookup',
    icon: 'search',
  },
  {
    id: 'maps',
    title: 'Google Maps',
    description: 'Turn-by-turn navigation and place search',
    icon: 'map-pin',
  },
  {
    id: 'system',
    title: 'System & Device',
    description: 'Wi-Fi, Bluetooth, flashlight, battery, and settings',
    icon: 'settings',
  },
  {
    id: 'music',
    title: 'Music Player',
    description: 'Playback control for local audio and music apps',
    icon: 'music',
  },
];

const PERMISSION_OPTIONS: readonly SegmentedOption<AppPermissionLevel>[] = [
  { value: 'FULL', label: 'Full', tone: 'secondary' },
  { value: 'CONFIRM', label: 'Ask', tone: 'warning' },
  { value: 'BLOCKED', label: 'Block', tone: 'danger' },
];

// Keep SettingsTypography reference for presentation consistency
void SettingsTypography;

interface AppPermissionsSettingsScreenProps {
  onBack: () => void;
}

export const AppPermissionsSettingsScreen: React.FC<AppPermissionsSettingsScreenProps> = ({
  onBack,
}) => {
  const { appPermissions, setAppPermission } = useSettingsStore();

  return (
    <SettingsPageLayout
      title="Action permissions"
      subtitle="Choose what the assistant may do"
      onBack={onBack}
    >
      <SettingsSection>
        {APPS.map((item, index) => (
          <SettingsRow
            key={item.id}
            icon={item.icon}
            title={item.title}
            footer={
              <SettingsSegmentedControl
                options={PERMISSION_OPTIONS}
                value={appPermissions[item.id] ?? 'FULL'}
                onChange={(level) => setAppPermission(item.id, level)}
              />
            }
            last={index === APPS.length - 1}
          />
        ))}
      </SettingsSection>
    </SettingsPageLayout>
  );
};
