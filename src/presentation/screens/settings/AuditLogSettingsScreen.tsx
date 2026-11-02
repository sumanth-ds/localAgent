import React, { useState } from 'react';
import { View, StyleSheet, Text, Modal, TouchableOpacity } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { usePrivacyAuditStore, type AuditEventType } from '../../../state/usePrivacyAuditStore';
import { useTheme } from '../../../constants/DesignTokens';
import { type IconName } from '../../components/AppIcon';

interface AuditLogSettingsScreenProps {
  onBack: () => void;
}

function getEventMeta(type: AuditEventType): { title: string; icon: IconName } {
  switch (type) {
    case 'MIC_ACCESS':
      return { title: 'Microphone session', icon: 'mic' };
    case 'TOOL_EXEC':
      return { title: 'Device action executed', icon: 'zap' };
    case 'MEMORY_READ':
      return { title: 'Vault memory accessed', icon: 'database' };
    case 'NETWORK_BLOCKED':
      return { title: 'Network egress blocked', icon: 'shield' };
    case 'SECURITY_VIOLATION':
      return { title: 'Security policy check', icon: 'alert' };
    case 'WAKE_WORD':
      return { title: 'Voice wake-up (Hey Agent)', icon: 'zap' };
    case 'VOICE_SESSION':
      return { title: 'Voice mode conversation', icon: 'mic' };
    default:
      return { title: 'Privacy event', icon: 'shield' };
  }
}

export const AuditLogSettingsScreen: React.FC<AuditLogSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { auditEvents, totalBytesEgress, clearLogs, exportAuditJson } = usePrivacyAuditStore();
  const [jsonModalVisible, setJsonModalVisible] = useState(false);
  const [exportedJson, setExportedJson] = useState('');

  const handleExport = () => {
    setExportedJson(exportAuditJson());
    setJsonModalVisible(true);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Audit log"
        subtitle="Review security events and privacy activity"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Summary Section */}
        <SettingsSection title="Privacy status">
          <SettingsRow
            icon="shield"
            title="Network isolation"
            description="Offline by default. Zero external server egress."
            value={totalBytesEgress === null ? '0 bytes (Offline)' : `${totalBytesEgress} bytes`}
          />
          <SettingsRow
            icon="activity"
            title="Total recorded events"
            description="Security checks and tool calls recorded locally"
            value={`${auditEvents.length} events`}
            last
          />
        </SettingsSection>

        {/* Audit Events List */}
        <SettingsSection title={`Activity records (${auditEvents.length})`}>
          {auditEvents.length === 0 ? (
            <SettingsRow
              icon="info"
              title="No events recorded"
              description="Assistant tool executions and privacy events will be logged here."
              last
            />
          ) : (
            auditEvents.map((event, index) => {
              const meta = getEventMeta(event.type);
              const timeStr = new Date(event.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });
              return (
                <SettingsRow
                  key={event.id}
                  icon={meta.icon}
                  title={meta.title}
                  description={`${timeStr} · ${event.description}`}
                  value="Verified offline"
                  last={index === auditEvents.length - 1}
                />
              );
            })
          )}
        </SettingsSection>

        {/* Actions */}
        <SettingsSection title="Log management">
          <SettingsRow
            icon="file-text"
            title="View raw JSON export"
            description="Inspect technical audit payload"
            onPress={handleExport}
          />
          <SettingsRow
            icon="trash"
            title="Clear audit activity"
            description="Delete all local event history from device memory"
            danger
            onPress={clearLogs}
            last
          />
        </SettingsSection>
      </ScrollView>

      {/* Raw JSON Modal */}
      <Modal visible={jsonModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Raw Audit JSON</Text>
            <ScrollView style={styles.modalScroll}>
              <Text style={[styles.modalCode, { color: theme.textSecondary }]}>{exportedJson}</Text>
            </ScrollView>
            <TouchableOpacity
              style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
              onPress={() => setJsonModalVisible(false)}
            >
              <Text style={[styles.closeBtnText, { color: theme.textPrimary }]}>Close</Text>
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
  content: {
    padding: 16,
    paddingBottom: 100,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 20,
  },
  modalBox: {
    borderRadius: 18,
    borderWidth: 1,
    maxHeight: '80%',
    padding: 18,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  modalScroll: {
    marginBottom: 14,
  },
  modalCode: {
    fontFamily: 'monospace',
    fontSize: 11,
    lineHeight: 16,
  },
  closeBtn: {
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  closeBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
