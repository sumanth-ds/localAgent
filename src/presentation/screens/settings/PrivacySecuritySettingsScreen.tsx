import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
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
  onOpenAppLock?: () => void;
  onOpenActionPermissions?: () => void;
  onOpenMemory?: () => void;
  onOpenAuditLog?: () => void;
}

export const PrivacySecuritySettingsScreen: React.FC<PrivacySecuritySettingsScreenProps> = ({
  onBack,
  onOpenAppLock,
  onOpenActionPermissions,
  onOpenMemory,
  onOpenAuditLog,
}) => {
  const theme = useTheme();
  const { totalBytesEgress, auditEvents, clearLogs } = usePrivacyAuditStore();
  const { memories, clearAll: clearMemories } = useMemoryStore();
  const { authenticateSensitiveAction } = useBiometricAuthStore();

  const [shredConfirmVisible, setShredConfirmVisible] = useState(false);
  const [clearedNoticeVisible, setClearedNoticeVisible] = useState(false);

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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Privacy & Security"
        subtitle="Biometric security and data protection"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <SettingsSection title="Security">
          <SettingsRow
            icon="shield"
            title="App Lock"
            description="Biometrics, auto-lock, and screenshot protection"
            onPress={onOpenAppLock}
            last
          />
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
