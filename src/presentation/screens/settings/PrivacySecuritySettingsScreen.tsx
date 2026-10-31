import React, { useState } from 'react';
import { View, StyleSheet, Switch } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { usePrivacyAuditStore } from '../../../state/usePrivacyAuditStore';
import { useMemoryStore } from '../../../state/useMemoryStore';
import { useBiometricAuthStore } from '../../../state/useBiometricAuthStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsRow, SettingsSection } from './SettingsList';
import { CustomPopupModal } from '../../components/CustomPopupModal';

interface PrivacySecuritySettingsScreenProps {
  onBack: () => void;
  onOpenActionPermissions?: () => void;
  onOpenMemory?: () => void;
  onOpenAuditLog?: () => void;
}

const TIMEOUT_OPTIONS = [
  { label: 'Immediately upon exit', value: 0 },
  { label: '30 seconds', value: 30000 },
  { label: '1 minute', value: 60000 },
  { label: '5 minutes', value: 300000 },
  { label: '15 minutes', value: 900000 },
];

export const PrivacySecuritySettingsScreen: React.FC<PrivacySecuritySettingsScreenProps> = ({
  onBack,
  onOpenActionPermissions,
  onOpenMemory,
  onOpenAuditLog,
}) => {
  const theme = useTheme();
  const { totalBytesEgress, auditEvents, clearLogs } = usePrivacyAuditStore();
  const { memories, clearAll: clearMemories } = useMemoryStore();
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
    authenticateSensitiveAction,
  } = useBiometricAuthStore();

  const [shredConfirmVisible, setShredConfirmVisible] = useState(false);
  const [clearedNoticeVisible, setClearedNoticeVisible] = useState(false);
  const [timeoutModalVisible, setTimeoutModalVisible] = useState(false);

  const handleOpenMemory = async () => {
    const verified = await authenticateSensitiveAction('view private memory vault');
    if (verified) {
      onOpenMemory?.();
    }
  };

  const handleOpenShredConfirm = async () => {
    const verified = await authenticateSensitiveAction('erase all saved data');
    if (verified) {
      setShredConfirmVisible(true);
    }
  };

  const confirmShredData = async () => {
    setShredConfirmVisible(false);
    await clearMemories();
    clearLogs();
    setClearedNoticeVisible(true);
  };

  const currentTimeoutLabel =
    TIMEOUT_OPTIONS.find((opt) => opt.value === autoLockTimeoutMs)?.label || 'Immediately';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Privacy & Security"
        subtitle="Biometric security and data protection"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Biometric App Lock Section */}
        <SettingsSection title="Biometric Security">
          <SettingsRow
            icon="shield"
            title="App Lock"
            description="Require fingerprint or face authentication to open app"
            right={
              <Switch
                value={appLockEnabled}
                onValueChange={(val) => {
                  void setAppLockEnabled(val);
                }}
                thumbColor="#FFFFFF"
                trackColor={{ false: theme.border, true: theme.accentPrimary }}
              />
            }
            last={!appLockEnabled}
          />

          {appLockEnabled && (
            <>
              <SettingsRow
                icon="shield"
                title="Device credential fallback"
                description="Allow device PIN, pattern or password if biometrics fail"
                right={
                  <Switch
                    value={deviceCredentialFallbackAllowed}
                    onValueChange={(val) => {
                      void setDeviceCredentialFallbackAllowed(val);
                    }}
                    thumbColor="#FFFFFF"
                    trackColor={{ false: theme.border, true: theme.accentPrimary }}
                  />
                }
              />
              <SettingsRow
                icon="shield"
                title="App switcher protection"
                description="Hide preview in recent-apps list and block screenshots"
                right={
                  <Switch
                    value={hideInAppSwitcher}
                    onValueChange={(val) => {
                      void setHideInAppSwitcher(val);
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
                    onValueChange={(val) => {
                      void setRequireAuthForSensitiveActions(val);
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
          )}
        </SettingsSection>

        <SettingsSection title="Privacy">
          <SettingsRow
            icon="shield"
            title="Network activity"
            description="Network egress is not currently measured by this app."
            value={totalBytesEgress === null ? 'Not measured' : `${totalBytesEgress} bytes`}
          />
          <SettingsRow
            icon="shield"
            title="Action permissions"
            description="Set Full, Ask, or Block for each app"
            onPress={onOpenActionPermissions}
          />
          <SettingsRow
            icon="database"
            title="Saved memories"
            description="Items stored on this device"
            value={`${memories.length}`}
            onPress={handleOpenMemory}
            last
          />
        </SettingsSection>

        <SettingsSection title="Privacy activity">
          <SettingsRow
            icon="file-text"
            title="Audit log"
            description={`${auditEvents.length} events recorded on this device`}
            onPress={onOpenAuditLog}
          />
          <SettingsRow
            icon="trash"
            title="Erase saved data and logs"
            description="Remove saved memories and privacy activity"
            danger
            onPress={handleOpenShredConfirm}
            last
          />
        </SettingsSection>
      </ScrollView>

      {/* Timeout Selection Modal */}
      <CustomPopupModal
        visible={timeoutModalVisible}
        title="Auto-Lock Timeout"
        message="Select how quickly the app locks when running in the background:"
        icon="clock"
        iconColor={theme.accentPrimary}
        onDismiss={() => setTimeoutModalVisible(false)}
        actions={[
          ...TIMEOUT_OPTIONS.map((opt) => ({
            text: opt.label + (opt.value === autoLockTimeoutMs ? '  ✓' : ''),
            style: (opt.value === autoLockTimeoutMs ? 'primary' : 'default') as 'primary' | 'default',
            onPress: () => {
              setAutoLockTimeoutMs(opt.value);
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

      {/* Confirmation Modal for Data Erasure */}
      <CustomPopupModal
        visible={shredConfirmVisible}
        title="Erase saved data?"
        message="This will permanently delete all saved memories and local privacy logs from this device."
        icon="trash"
        iconColor={theme.accentDanger}
        onDismiss={() => setShredConfirmVisible(false)}
        actions={[
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => setShredConfirmVisible(false),
          },
          {
            text: 'Erase data',
            style: 'destructive',
            onPress: confirmShredData,
          },
        ]}
      />

      {/* Notice Modal when Cleared */}
      <CustomPopupModal
        visible={clearedNoticeVisible}
        title="Data Cleared"
        message="Saved memories and local privacy logs were successfully erased."
        icon="check-circle"
        iconColor={theme.accentSecondary}
        onDismiss={() => setClearedNoticeVisible(false)}
        actions={[
          {
            text: 'OK',
            style: 'primary',
            onPress: () => setClearedNoticeVisible(false),
          },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 100,
  },
});
