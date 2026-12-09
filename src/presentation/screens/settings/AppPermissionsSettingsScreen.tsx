import React from 'react';
import {
  useSettingsStore,
  type AppPermissionLevel,
  type ConfirmationCategory,
  type CategoryConfirmationOverride,
} from '../../../state/useSettingsStore';
import { SettingsTypography } from '../../../constants/DesignTokens';
import { type IconName } from '../../components/AppIcon';
import type { AppTarget } from '../../../types/agentControl';
import { SettingsRow, SettingsSection } from './SettingsList';
import {
  SettingsPageLayout,
  SettingsSegmentedControl,
  SettingsSwitch,
  type SegmentedOption,
} from './components';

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

const CONFIRMATION_OVERRIDE_OPTIONS: readonly SegmentedOption<CategoryConfirmationOverride>[] = [
  { value: 'GLOBAL', label: 'Global', tone: 'primary' },
  { value: 'ALWAYS_ASK', label: 'Ask', tone: 'warning' },
  { value: 'AUTO_EXECUTE', label: 'Auto', tone: 'secondary' },
];

interface ConfirmationCategoryItem {
  id: ConfirmationCategory;
  title: string;
  description: string;
  icon: IconName;
}

const CONFIRMATION_CATEGORIES: ConfirmationCategoryItem[] = [
  {
    id: 'phone',
    title: 'Phone Calls',
    description: 'Outbound calls & contact dial actions',
    icon: 'phone',
  },
  {
    id: 'sms',
    title: 'SMS Messages',
    description: 'Text message composition & dispatch',
    icon: 'message-circle',
  },
  {
    id: 'whatsapp',
    title: 'WhatsApp Messages',
    description: 'WhatsApp chats & voice call actions',
    icon: 'whatsapp',
  },
  {
    id: 'other',
    title: 'Other Actions & Tools',
    description: 'External apps, system toggles & tool executions',
    icon: 'apps',
  },
];

// Keep SettingsTypography reference for presentation consistency
void SettingsTypography;

interface AppPermissionsSettingsScreenProps {
  onBack: () => void;
}

export const AppPermissionsSettingsScreen: React.FC<AppPermissionsSettingsScreenProps> = ({
  onBack,
}) => {
  const {
    appPermissions,
    setAppPermission,
    globalActionConfirmationEnabled,
    setGlobalActionConfirmationEnabled,
    actionConfirmationOverrides,
    setActionConfirmationOverride,
  } = useSettingsStore();

  return (
    <SettingsPageLayout
      title="Action permissions"
      subtitle="Control confirmations and app access"
      onBack={onBack}
    >
      <SettingsSection title="Global Action Confirmations">
        <SettingsRow
          icon="shield"
          title="Require confirmation before actions"
          description="Master toggle for calls, messages, and tool actions"
          right={
            <SettingsSwitch
              value={globalActionConfirmationEnabled}
              onValueChange={setGlobalActionConfirmationEnabled}
              accessibilityLabel="Require confirmation before actions"
            />
          }
        />
        {CONFIRMATION_CATEGORIES.map((category, index) => (
          <SettingsRow
            key={category.id}
            icon={category.icon}
            title={category.title}
            description={category.description}
            footer={
              <SettingsSegmentedControl
                options={CONFIRMATION_OVERRIDE_OPTIONS}
                value={actionConfirmationOverrides[category.id] ?? 'GLOBAL'}
                onChange={(mode) => setActionConfirmationOverride(category.id, mode)}
              />
            }
            last={index === CONFIRMATION_CATEGORIES.length - 1}
          />
        ))}
      </SettingsSection>

      <SettingsSection title="Per-App Access">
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
