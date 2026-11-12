import React, { useState } from 'react';
import { SettingsRow, SettingsSection } from './SettingsList';
import { CustomPopupModal } from '../../components/CustomPopupModal';
import { useTheme } from '../../../constants/DesignTokens';
import { useBiometricAuthStore } from '../../../state/useBiometricAuthStore';
import { SettingsPageLayout, SettingsSwitch } from './components';

interface AppLockSettingsScreenProps {
  onBack: () => void;
}

const TIMEOUT_OPTIONS = [
  { label: 'Immediately upon exit', value: 0 },
  { label: '30 seconds', value: 30000 },
  { label: '1 minute', value: 60000 },
  { label: '5 minutes', value: 300000 },
  { label: '15 minutes', value: 900000 },
];

export const AppLockSettingsScreen: React.FC<AppLockSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const {
    appLockEnabled,
    deviceCredentialFallbackAllowed,
    hideInAppSwitcher,
    autoLockTimeoutMs,
    requireAuthForSensitiveActions,
    availability,
    setAppLockEnabled,
    setDeviceCredentialFallbackAllowed,
    setHideInAppSwitcher,
    setAutoLockTimeoutMs,
    setRequireAuthForSensitiveActions,
  } = useBiometricAuthStore();
  const [timeoutModalVisible, setTimeoutModalVisible] = useState(false);
  const currentTimeoutLabel =
    TIMEOUT_OPTIONS.find((option) => option.value === autoLockTimeoutMs)?.label || 'Immediately';

  return (
    <SettingsPageLayout title="App Lock" onBack={onBack}>
      <SettingsSection>
        <SettingsRow
          icon="shield"
          title="Enable App Lock"
          right={
            <SettingsSwitch
              value={appLockEnabled}
              onValueChange={(enabled) => {
                void setAppLockEnabled(enabled);
              }}
            />
          }
          last={!appLockEnabled}
        />

        {appLockEnabled ? (
          <>
            <SettingsRow
              icon="shield"
              title="Device credential fallback"
              right={
                <SettingsSwitch
                  value={deviceCredentialFallbackAllowed}
                  onValueChange={(enabled) => {
                    void setDeviceCredentialFallbackAllowed(enabled);
                  }}
                />
              }
            />
            <SettingsRow
              icon="shield"
              title="Protect sensitive actions"
              right={
                <SettingsSwitch
                  value={requireAuthForSensitiveActions}
                  onValueChange={(enabled) => {
                    void setRequireAuthForSensitiveActions(enabled);
                  }}
                />
              }
            />
            <SettingsRow
              icon="clock"
              title="Auto-lock timeout"
              value={currentTimeoutLabel}
              onPress={() => setTimeoutModalVisible(true)}
            />
            <SettingsRow
              icon="database"
              title="Keystore backing"
              value={availability?.isHardwareBacked ? 'Hardware TEE' : 'Android Keystore'}
            />
            <SettingsRow
              icon="shield"
              title="App switcher protection"
              right={
                <SettingsSwitch
                  value={hideInAppSwitcher}
                  onValueChange={(enabled) => {
                    void setHideInAppSwitcher(enabled);
                  }}
                />
              }
              last
            />
          </>
        ) : null}
      </SettingsSection>

      <CustomPopupModal
        visible={timeoutModalVisible}
        title="Auto-Lock Timeout"
        message="Select how quickly the app locks when running in the background:"
        icon="clock"
        iconColor={theme.accentPrimary}
        onDismiss={() => setTimeoutModalVisible(false)}
        actions={[
          ...TIMEOUT_OPTIONS.map((option) => ({
            text: option.label + (option.value === autoLockTimeoutMs ? '  ✓' : ''),
            style: (option.value === autoLockTimeoutMs ? 'primary' : 'default') as 'primary' | 'default',
            onPress: () => {
              void setAutoLockTimeoutMs(option.value);
              setTimeoutModalVisible(false);
            },
          })),
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => setTimeoutModalVisible(false),
          },
        ]}
      />
    </SettingsPageLayout>
  );
};
