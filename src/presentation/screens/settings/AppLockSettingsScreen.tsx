import React, { useState } from 'react';
import { View, StyleSheet, Switch } from 'react-native';
import { SettingsScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { CustomPopupModal } from '../../components/CustomPopupModal';
import { useTheme } from '../../../constants/DesignTokens';
import { useBiometricAuthStore } from '../../../state/useBiometricAuthStore';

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
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader title="App Lock" onBack={onBack} />
      <SettingsScrollView contentContainerStyle={styles.content}>
        <SettingsSection title="Unlock protection">
          <SettingsRow
            icon="shield"
            title="Enable App Lock"
            description="Require fingerprint or face authentication to open app"
            right={
              <Switch
                value={appLockEnabled}
                onValueChange={(enabled) => {
                  void setAppLockEnabled(enabled);
                }}
                thumbColor="#FFFFFF"
                trackColor={{ false: theme.border, true: theme.accentPrimary }}
              />
            }
            last={!appLockEnabled}
          />

          {appLockEnabled ? (
            <>
              <SettingsRow
                icon="shield"
                title="Device credential fallback"
                description="Allow device PIN, pattern or password if biometrics fail"
                right={
                  <Switch
                    value={deviceCredentialFallbackAllowed}
                    onValueChange={(enabled) => {
                      void setDeviceCredentialFallbackAllowed(enabled);
                    }}
                    thumbColor="#FFFFFF"
                    trackColor={{ false: theme.border, true: theme.accentPrimary }}
                  />
                }
              />
              <SettingsRow
                icon="shield"
                title="Protect sensitive actions"
                description="Re-authenticate before viewing vault or erasing data"
                right={
                  <Switch
                    value={requireAuthForSensitiveActions}
                    onValueChange={(enabled) => {
                      void setRequireAuthForSensitiveActions(enabled);
                    }}
                    thumbColor="#FFFFFF"
                    trackColor={{ false: theme.border, true: theme.accentPrimary }}
                  />
                }
              />
              <SettingsRow
                icon="clock"
                title="Auto-lock timeout"
                description="Lock app again after background inactivity"
                value={currentTimeoutLabel}
                onPress={() => setTimeoutModalVisible(true)}
              />
              <SettingsRow
                icon="database"
                title="Keystore backing"
                description="Android hardware security architecture"
                value={availability?.isHardwareBacked ? 'Hardware TEE' : 'Android Keystore'}
                last
              />
            </>
          ) : null}
        </SettingsSection>

        <SettingsSection title="Screen privacy">
          <SettingsRow
            icon="shield"
            title="App switcher protection"
            description="Hide preview in recent-apps list and block screenshots"
            right={
              <Switch
                value={hideInAppSwitcher}
                onValueChange={(enabled) => {
                  void setHideInAppSwitcher(enabled);
                }}
                thumbColor="#FFFFFF"
                trackColor={{ false: theme.border, true: theme.accentPrimary }}
              />
            }
            last
          />
        </SettingsSection>
      </SettingsScrollView>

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
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 100 },
});
