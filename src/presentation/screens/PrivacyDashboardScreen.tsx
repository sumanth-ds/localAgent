import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert, Modal, ScrollView } from 'react-native';
import { usePrivacyAuditStore, type AuditEventType } from '../../state/usePrivacyAuditStore';
import { useMemoryStore } from '../../state/useMemoryStore';
import { useConversationStore } from '../../state/useConversationStore';
import { DesignTokens, useTheme } from '../../constants/DesignTokens';
import ExpoAgentTools from '../../../modules/expo-agent-tools/src';

export const PrivacyDashboardScreen: React.FC = () => {
  const theme = useTheme();
  const { totalBytesEgress, egressMeasurementStatus, egressMeasurementScope, auditEvents, clearLogs, exportAuditJson, updateNetworkEgress } = usePrivacyAuditStore();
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

  const getTagColor = (type: AuditEventType) => {
    switch (type) {
      case 'SECURITY_VIOLATION':
        return DesignTokens.colors.error;
      case 'MIC_ACCESS':
        return theme.accentPrimary;
      case 'TOOL_EXEC':
        return DesignTokens.colors.warning;
      case 'MEMORY_READ':
      return DesignTokens.colors.textSecondary;
    case 'WAKE_WORD':
      return theme.accentPrimary;
    case 'VOICE_SESSION':
      return theme.accentPrimary;
      default:
        return DesignTokens.colors.success;
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Text style={[styles.title, { color: theme.textPrimary }]}>Privacy Dashboard</Text>
      <Text style={[styles.subtitle, { color: theme.textSecondary }]}>On-device privacy overview</Text>

      <View style={[styles.meterCard, { backgroundColor: theme.isDark ? '#064E3B' : '#EAF7F0', borderColor: theme.isDark ? '#059669' : '#B6E4C9' }]}>
        <Text style={[styles.meterLabel, { color: theme.isDark ? '#A7F3D0' : '#27734A' }]}>APP NETWORK EGRESS</Text>
        <Text style={[styles.meterValue, { color: theme.textPrimary }]}>
          {egressMeasurementStatus === 'unavailable' || totalBytesEgress === null ? 'Not measured' : `${(totalBytesEgress / (1024 * 1024)).toFixed(2)} MB`}
        </Text>
        <Text style={[styles.meterSubtext, { color: theme.textSecondary }]}>
          {egressMeasurementScope === 'app_uid_since_boot'
            ? 'Android app-UID transmitted bytes since device boot; includes all app processes and is not per-request attribution.'
            : 'Android app-UID traffic counters are unavailable on this device.'}
        </Text>
      </View>

      <View style={styles.actionRow}>
        <TouchableOpacity style={[styles.exportBtn, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]} onPress={handleExport}>
          <Text style={[styles.exportBtnText, { color: theme.accentPrimary }]}>Export audit log</Text>
        </TouchableOpacity>

        <TouchableOpacity style={[styles.purgeBtn, { backgroundColor: theme.isDark ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2', borderColor: theme.accentDanger }]} onPress={handlePurgeAll}>
          <Text style={[styles.purgeBtnText, { color: theme.accentDanger }]}>Erase local data</Text>
        </TouchableOpacity>
      </View>

      <Text style={[styles.logTitle, { color: theme.textPrimary }]}>Device activity ({auditEvents.length})</Text>
      <FlatList
        data={auditEvents}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={[styles.logItem, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            <View style={styles.logHeader}>
              <Text style={[styles.logType, { color: getTagColor(item.type) }]}>{item.type}</Text>
              <Text style={[styles.logTime, { color: theme.textMuted }]}>{new Date(item.timestamp).toLocaleTimeString()}</Text>
            </View>
            <Text style={[styles.logDesc, { color: theme.textSecondary }]}>{item.description}</Text>
          </View>
        )}
      />

      {/* Audit Export Modal */}
      <Modal visible={exportModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Local audit export</Text>
            <ScrollView style={[styles.modalBody, { backgroundColor: theme.inputBg }]}>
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
    backgroundColor: DesignTokens.colors.backgroundDark,
    padding: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: DesignTokens.colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: DesignTokens.colors.textSecondary,
    marginBottom: 16,
  },
  meterCard: {
    backgroundColor: '#064E3B',
    borderColor: '#059669',
    borderWidth: 1,
    borderRadius: 12,
    padding: 18,
    alignItems: 'center',
    marginBottom: 14,
  },
  meterLabel: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  meterValue: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '900',
    marginVertical: 4,
  },
  meterSubtext: {
    color: '#D1FAE5',
    fontSize: 12,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  exportBtn: {
    flex: 1,
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  exportBtnText: {
    color: DesignTokens.colors.accentPrimary,
    fontWeight: '600',
    fontSize: 13,
  },
  purgeBtn: {
    flex: 1,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderColor: DesignTokens.colors.error,
    borderWidth: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  purgeBtnText: {
    color: DesignTokens.colors.error,
    fontWeight: '700',
    fontSize: 13,
  },
  logTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: DesignTokens.colors.textPrimary,
    marginBottom: 8,
  },
  logItem: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
  },
  logHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  logType: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  logTime: {
    color: DesignTokens.colors.textMuted,
    fontSize: 11,
  },
  logDesc: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 13,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    padding: 16,
  },
  modalContent: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    maxHeight: '80%',
  },
  modalTitle: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  modalBody: {
    backgroundColor: '#0a0d14',
    padding: 10,
    borderRadius: 6,
    marginBottom: 12,
  },
  modalJson: {
    color: '#10B981',
    fontFamily: 'monospace',
    fontSize: 11,
  },
  closeBtn: {
    backgroundColor: DesignTokens.colors.accentPrimary,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  closeBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
