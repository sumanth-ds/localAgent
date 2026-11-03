import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert, Modal, ScrollView, Platform } from 'react-native';
import { usePrivacyAuditStore, type AuditEventType } from '../../state/usePrivacyAuditStore';
import { useMemoryStore } from '../../state/useMemoryStore';
import { useConversationStore } from '../../state/useConversationStore';
import { useTheme } from '../../constants/DesignTokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { AppIcon, type IconName } from '../components/AppIcon';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';

export const PrivacyDashboardScreen: React.FC = () => {
  const theme = useTheme();
  const {
    totalBytesEgress,
    egressMeasurementStatus,
    egressMeasurementScope,
    auditEvents,
    clearLogs,
    exportAuditJson,
    updateNetworkEgress,
  } = usePrivacyAuditStore();
  const { clearAll } = useMemoryStore();
  const clearAllConversations = useConversationStore((state) => state.clearAllConversations);
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [exportedContent, setExportedContent] = useState('');

  useEffect(() => {
    let active = true;
    const sample = () => {
      try {
        const stats = ExpoAgentTools?.getNetworkTrafficStats
          ? JSON.parse(ExpoAgentTools.getNetworkTrafficStats()) as {
            supported?: boolean;
            txBytes?: number | null;
            scope?: 'app_uid_since_boot' | 'unavailable';
          }
          : null;
        if (!active) return;
        if (stats?.supported && typeof stats.txBytes === 'number' && stats.txBytes >= 0) {
          updateNetworkEgress(stats.txBytes, 'app_uid_since_boot');
        } else {
          updateNetworkEgress(null, null);
        }
      } catch (error) {
        console.warn('[PrivacyDashboard] Could not read Android UID network stats:', error);
        if (active) updateNetworkEgress(null, null);
      }
    };
    sample();
    const interval = setInterval(sample, 10_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [updateNetworkEgress]);

  const handlePurgeAll = () => {
    Alert.alert(
      'Emergency Data Shredding',
      'This will clear conversation history, saved memories and privacy logs. The memory encryption key will also be removed. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Erase All Data',
          style: 'destructive',
          onPress: async () => {
            try {
              await clearAll();
              await clearAllConversations();
              clearLogs();
              Alert.alert('Data Cleared', 'Conversation history, memories and privacy logs were cleared from this device.');
            } catch {
              Alert.alert('Data could not be fully erased', 'At least one encrypted local store could not be cleared. Review storage status and try again.');
            }
          },
        },
      ]
    );
  };

  const handleExport = () => {
    const json = exportAuditJson();
    setExportedContent(json);
    setExportModalVisible(true);
  };

  const getEventIcon = (type: AuditEventType): IconName => {
    switch (type) {
      case 'SECURITY_VIOLATION':
        return 'shield';
      case 'MIC_ACCESS':
        return 'mic';
      case 'TOOL_EXEC':
        return 'cpu';
      case 'MEMORY_READ':
        return 'database';
      case 'WAKE_WORD':
        return 'zap';
      case 'VOICE_SESSION':
        return 'mic';
      default:
        return 'check-circle';
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="Privacy & Data"
        subtitle="On-device privacy overview and logs"
        showPrivacyBadge
      />

      <FlatList
        data={auditEvents}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.headerSection}>
            <View
              style={[
                styles.meterCard,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.cardBorder,
                },
              ]}
            >
              <View style={[styles.meterBadge, { backgroundColor: theme.activeTabBg }]}>
                <AppIcon name="shield" size={16} color={theme.accentPrimary} />
                <Text style={[styles.meterLabel, { color: theme.accentPrimary }]}>
                  APP NETWORK EGRESS
                </Text>
              </View>
              <Text style={[styles.meterValue, { color: theme.textPrimary }]}>
                {egressMeasurementStatus === 'unavailable' || totalBytesEgress === null
                  ? 'Not measured'
                  : `${(totalBytesEgress / (1024 * 1024)).toFixed(2)} MB`}
              </Text>
              <Text style={[styles.meterSubtext, { color: theme.textSecondary }]}>
                {egressMeasurementScope === 'app_uid_since_boot'
                  ? 'Android app-UID transmitted bytes since device boot; includes all app processes.'
                  : 'Android app-UID traffic counters are unavailable on this device.'}
              </Text>
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
                onPress={handleExport}
                activeOpacity={0.7}
              >
                <AppIcon name="folder" size={16} color={theme.accentPrimary} />
                <Text style={[styles.actionBtnText, { color: theme.accentPrimary }]}>Export audit log</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: theme.card, borderColor: theme.accentDanger }]}
                onPress={handlePurgeAll}
                activeOpacity={0.7}
              >
                <AppIcon name="trash" size={16} color={theme.accentDanger} />
                <Text style={[styles.actionBtnText, { color: theme.accentDanger }]}>Erase local data</Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.logTitle, { color: theme.textSecondary }]}>
              Device activity ({auditEvents.length})
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={[styles.logItem, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <View style={[styles.iconContainer, { backgroundColor: theme.activeTabBg }]}>
              <AppIcon name={getEventIcon(item.type)} size={18} color={theme.accentPrimary} />
            </View>
            <View style={styles.logContent}>
              <View style={styles.logHeader}>
                <Text style={[styles.logType, { color: theme.textPrimary }]}>{item.type}</Text>
                <Text style={[styles.logTime, { color: theme.textMuted }]}>
                  {new Date(item.timestamp).toLocaleTimeString()}
                </Text>
              </View>
              <Text style={[styles.logDesc, { color: theme.textSecondary }]}>{item.description}</Text>
            </View>
          </View>
        )}
      />

      {/* Audit Export Modal */}
      <Modal visible={exportModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Local audit export</Text>
            <ScrollView style={[styles.modalBody, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder }]}>
              <Text style={[styles.modalJson, { color: theme.textSecondary }]}>{exportedContent}</Text>
            </ScrollView>
            <TouchableOpacity
              style={[styles.closeBtn, { backgroundColor: theme.accentPrimary }]}
              onPress={() => setExportModalVisible(false)}
            >
              <Text style={[styles.closeBtnText, { color: theme.primaryActionText }]}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 100,
  },
  headerSection: {
    paddingTop: 8,
  },
  meterCard: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 18,
    alignItems: 'center',
    marginBottom: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  meterBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 8,
  },
  meterLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  meterValue: {
    fontSize: 32,
    fontWeight: '900',
    marginVertical: 4,
  },
  meterSubtext: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 16,
    paddingHorizontal: 8,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    paddingVertical: 12,
    borderRadius: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 4,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  actionBtnText: {
    fontWeight: '700',
    fontSize: 13,
  },
  logTitle: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
    marginLeft: 4,
  },
  logItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 22,
    padding: 14,
    marginBottom: 10,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 6,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  logContent: {
    flex: 1,
  },
  logHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  logType: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  logTime: {
    fontSize: 11,
  },
  logDesc: {
    fontSize: 13,
    lineHeight: 17,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 16,
  },
  modalContent: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 18,
    maxHeight: '80%',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  modalBody: {
    borderWidth: 1,
    padding: 12,
    borderRadius: 14,
    marginBottom: 14,
  },
  modalJson: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 11,
  },
  closeBtn: {
    paddingVertical: 12,
    borderRadius: 16,
    alignItems: 'center',
  },
  closeBtnText: {
    fontWeight: '700',
    fontSize: 14,
  },
});
