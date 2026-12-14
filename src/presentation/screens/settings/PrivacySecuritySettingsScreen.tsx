import React, { useState, useEffect } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, FlatList, Modal } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { usePrivacyAuditStore, type AppNetworkActivityRecord } from '../../../state/usePrivacyAuditStore';
import { useMemoryStore } from '../../../state/useMemoryStore';
import { useBiometricAuthStore } from '../../../state/useBiometricAuthStore';
import { useTheme, SettingsTypography } from '../../../shared/theme';
import { SettingsRow, SettingsSection } from './SettingsList';
import { CustomPopupModal } from '../../components/CustomPopupModal';
import { AppIcon, type IconName } from '../../components/AppIcon';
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
        <View
          style={[
            styles.zeroEgressBanner,
            { backgroundColor: theme.accentSoft, borderColor: theme.accentPrimary },
          ]}
        >
          <AppIcon name="shield" size={18} color={theme.accentPrimary} />
          <View style={styles.zeroEgressTextWrap}>
            <Text style={[styles.zeroEgressTitle, { color: theme.textPrimary }]}>
              {totalBytesEgress === 0
                ? 'Zero-Egress Verified • 0 B Uploaded'
                : `Egress Monitored • ${formatBytesToMB(totalBytesEgress)}`}
            </Text>
            <Text style={[styles.zeroEgressSubtitle, { color: theme.textSecondary }]}>
              Prompts, voice audio, and memories stay 100% on-device.
            </Text>
          </View>
        </View>

        <SettingsSection>
          <SettingsRow
            icon="shield"
            title="App Lock"
            onPress={onOpenAppLock}
          />
          <SettingsRow
            icon="wifi"
            title="Network activity"
            value={formatBytesToMB(totalDisplayBytes)}
            onPress={onOpenNetworkActivity || handleShowNetworkHistory}
          />
          <SettingsRow
            icon="shield"
            title="Action permissions"
            onPress={onOpenActionPermissions}
          />
          <SettingsRow
            icon="database"
            title="Saved memories"
            value={`${memories.length}`}
            onPress={handleOpenMemory}
          />
          <SettingsRow
            icon="file-text"
            title="Audit log"
            value={`${auditEvents.length} events`}
            onPress={onOpenAuditLog}
          />
          <SettingsRow
            icon="trash"
            title="Erase saved data and logs"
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
            <TouchableOpacity
              onPress={() => setNetworkHistoryVisible(false)}
              style={styles.backButton}
              accessibilityRole="button"
              accessibilityLabel="Close network activity history"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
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
                        name={getActivityIcon(item.activityType) as IconName}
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
  zeroEgressBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 16,
  },
  zeroEgressTextWrap: {
    flex: 1,
    gap: 2,
  },
  zeroEgressTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  zeroEgressSubtitle: {
    fontSize: 12,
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
    ...SettingsTypography.rowTitle,
    marginBottom: 2,
  },
  activityDescription: {
    ...SettingsTypography.rowSubtitle,
    marginBottom: 3,
  },
  activityTime: {
    ...SettingsTypography.caption,
  },
  dataColumn: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 60,
  },
  bytesValue: {
    ...SettingsTypography.rowValueActive,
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
    ...SettingsTypography.actionText,
  },
  summaryValue: {
    ...SettingsTypography.rowTitle,
  },
});
