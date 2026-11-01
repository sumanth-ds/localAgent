import React, { useState, useEffect } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, FlatList, Modal } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { usePrivacyAuditStore, type AppNetworkActivityRecord } from '../../../state/usePrivacyAuditStore';
import { useMemoryStore } from '../../../state/useMemoryStore';
import { useBiometricAuthStore } from '../../../state/useBiometricAuthStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsRow, SettingsSection } from './SettingsList';
import { CustomPopupModal } from '../../components/CustomPopupModal';
import { AppIcon } from '../../components/AppIcon';
import { updateNetworkActivityStats } from '../../../engine/ai/NetworkActivityTracker';

interface PrivacySecuritySettingsScreenProps {
  onBack: () => void;
  onOpenAppLock?: () => void;
  onOpenActionPermissions?: () => void;
  onOpenMemory?: () => void;
  onOpenAuditLog?: () => void;
  onOpenNetworkActivity?: () => void;
}

// Helper to convert bytes to MB
const formatBytesToMB = (bytes: number | null): string => {
  if (bytes === null || bytes === undefined) return 'Not measured';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(2)} MB`;
};

// Get icon for activity type
const getActivityIcon = (type: string) => {
  switch (type) {
    case 'download':
      return 'download';
    case 'upload':
      return 'upload';
    case 'api_call':
      return 'globe';
    case 'sync':
      return 'refresh-cw';
    case 'inference':
      return 'cpu';
    default:
      return 'activity';
  }
};

export const PrivacySecuritySettingsScreen: React.FC<PrivacySecuritySettingsScreenProps> = ({
  onBack,
  onOpenAppLock,
  onOpenActionPermissions,
  onOpenMemory,
  onOpenAuditLog,
  onOpenNetworkActivity,
}) => {
  const theme = useTheme();
  const { totalBytesEgress, auditEvents, clearLogs, networkActivityHistory, getNetworkActivityHistory } = usePrivacyAuditStore();
  const { memories, clearAll: clearMemories } = useMemoryStore();
  const { authenticateSensitiveAction } = useBiometricAuthStore();

  const [shredConfirmVisible, setShredConfirmVisible] = useState(false);
  const [clearedNoticeVisible, setClearedNoticeVisible] = useState(false);
  const [networkHistoryVisible, setNetworkHistoryVisible] = useState(false);
  const [networkHistory, setNetworkHistory] = useState<AppNetworkActivityRecord[]>([]);

  // Refresh network stats when screen is mounted
  useEffect(() => {
    updateNetworkActivityStats().catch((err) => {
      console.warn('[PrivacySecuritySettings] Failed to update network stats:', err);
    });
  }, []);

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

  const handleShowNetworkHistory = () => {
    if (onOpenNetworkActivity) {
      onOpenNetworkActivity();
      return;
    }
    const history = getNetworkActivityHistory();
    setNetworkHistory(history);
    setNetworkHistoryVisible(true);
  };

  const totalActivityBytes = networkHistory.reduce((sum, item) => sum + item.bytesUsed, 0);
  const totalHistoryBytes = networkActivityHistory.reduce((sum, item) => sum + item.bytesUsed, 0);
  const totalDisplayBytes = totalHistoryBytes > 0 ? totalHistoryBytes : (totalBytesEgress || 0);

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
            icon="wifi"
            title="Network activity"
            description="This app's internal traffic"
            value={formatBytesToMB(totalDisplayBytes)}
            onPress={onOpenNetworkActivity || handleShowNetworkHistory}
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

      {/* Network Activity History Modal */}
      <Modal
        visible={networkHistoryVisible}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setNetworkHistoryVisible(false)}
      >
        <View style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          {/* Modal Header */}
          <View style={[styles.modalHeader, { backgroundColor: theme.surface, borderBottomColor: theme.cardBorder }]}>
            <TouchableOpacity onPress={() => setNetworkHistoryVisible(false)} style={styles.backButton}>
              <AppIcon name="back" size={24} color={theme.accentPrimary} />
            </TouchableOpacity>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Network Activity</Text>
            <View style={{ width: 40 }} />
          </View>

          {/* Activity List */}
          {networkHistory.length === 0 ? (
            <View style={styles.emptyState}>
              <AppIcon name="wifi" size={48} color={theme.textMuted} />
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                No network activity recorded
              </Text>
            </View>
          ) : (
            <>
              {(() => {
                const totalActivityBytes = networkHistory.reduce((sum, item) => sum + item.bytesUsed, 0);
                return null;
              })()}
              <FlatList
                data={networkHistory}
                keyExtractor={(item, index) => `${item.activityName}-${item.timestamp}-${index}`}
                renderItem={({ item, index }) => (
                  <View
                    style={[
                      styles.activityItem,
                      { 
                        borderBottomColor: theme.cardBorder,
                        borderBottomWidth: index < networkHistory.length - 1 ? 1 : 0,
                      },
                    ]}
                  >
                    {/* Icon */}
                    <View style={[styles.iconBox, { backgroundColor: theme.surfaceElevated }]}>
                      <AppIcon
                        name={getActivityIcon(item.activityType) as any}
                        size={18}
                        color={theme.accentPrimary}
                        strokeWidth={1.8}
                      />
                    </View>

                    {/* Activity Details */}
                    <View style={styles.activityDetails}>
                      <Text style={[styles.activityName, { color: theme.textPrimary }]}>
                        {item.activityName}
                      </Text>
                      <Text style={[styles.activityDescription, { color: theme.textSecondary }]}>
                        {item.description}
                      </Text>
                      <Text style={[styles.activityTime, { color: theme.textMuted }]}>
                        {new Date(item.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </Text>
                    </View>

                    {/* Data Used */}
                    <View style={styles.dataColumn}>
                      <Text style={[styles.bytesValue, { color: theme.accentPrimary }]}>
                        {formatBytesToMB(item.bytesUsed)}
                      </Text>
                    </View>
                  </View>
                )}
                contentContainerStyle={styles.listContent}
              />

              {/* Summary Footer */}
              <View style={[styles.summaryFooter, { backgroundColor: theme.surface, borderTopColor: theme.cardBorder }]}>
                <View style={styles.summaryRow}>
                  <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
                    Total ({networkHistory.length} activities)
                  </Text>
                  <Text style={[styles.summaryValue, { color: theme.accentPrimary }]}>
                    {formatBytesToMB(totalActivityBytes)}
                  </Text>
                </View>
              </View>
            </>
          )}
        </View>
      </Modal>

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
  modalContainer: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.5,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  emptyText: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: '500',
  },
  listContent: {
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  activityItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    minHeight: 70,
    paddingVertical: 11,
    gap: 12,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  activityDetails: {
    flex: 1,
    minWidth: 0,
  },
  activityName: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
    marginBottom: 2,
  },
  activityDescription: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 3,
  },
  activityTime: {
    fontSize: 11,
    fontWeight: '500',
  },
  dataColumn: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 60,
  },
  bytesValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  summaryFooter: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  summaryValue: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
});
