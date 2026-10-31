import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Modal,
} from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { usePrivacyAuditStore } from '../../../state/usePrivacyAuditStore';
import { useMemoryStore } from '../../../state/useMemoryStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsRow, SettingsSection } from './SettingsList';

interface PrivacySecuritySettingsScreenProps {
  onBack: () => void;
  onOpenActionPermissions?: () => void;
  onOpenMemory?: () => void;
}

export const PrivacySecuritySettingsScreen: React.FC<PrivacySecuritySettingsScreenProps> = ({
  onBack,
  onOpenActionPermissions,
  onOpenMemory,
}) => {
  const theme = useTheme();
  const { totalBytesEgress, auditEvents, clearLogs, exportAuditJson } = usePrivacyAuditStore();
  const { memories, clearAll: clearMemories } = useMemoryStore();

  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [exportedJson, setExportedJson] = useState('');

  const handleExport = () => {
    const json = exportAuditJson();
    setExportedJson(json);
    setExportModalVisible(true);
  };

  const handleShredData = () => {
    Alert.alert(
      'Erase saved data?',
      'This permanently removes saved memories and privacy activity from this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Erase data',
          style: 'destructive',
          onPress: async () => {
            await clearMemories();
            clearLogs();
            Alert.alert('Data Cleared', 'Saved memories and privacy logs were cleared from this device.');
          },
        },
      ]
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Privacy & Security"
        subtitle="Control sensitive data and actions"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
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
            onPress={onOpenMemory}
            last
          />
        </SettingsSection>
        <SettingsSection title="Privacy activity">
          <SettingsRow icon="file-text" title="Audit log" description={`${auditEvents.length} events recorded on this device`} onPress={handleExport} />
          <SettingsRow icon="trash" title="Erase saved data and logs" description="Remove saved memories and privacy activity" danger onPress={handleShredData} last />
        </SettingsSection>

        {/* Export Modal */}
        <Modal visible={exportModalVisible} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={[styles.modalBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                Privacy activity
              </Text>
              <ScrollView style={styles.modalScroll}>
                <Text style={styles.modalCode}>{exportedJson}</Text>
              </ScrollView>
              <TouchableOpacity
                style={[styles.closeModalBtn, { backgroundColor: theme.accentPrimary }]}
                onPress={() => setExportModalVisible(false)}
              >
                <Text style={[styles.closeModalText, { color: theme.primaryActionText }]}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </ScrollView>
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
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    padding: 16,
  },
  modalBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    maxHeight: '80%',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 12,
  },
  modalScroll: {
    backgroundColor: '#0A0D14',
    padding: 10,
    borderRadius: 8,
    marginBottom: 14,
  },
  modalCode: {
    color: '#10B981',
    fontFamily: 'monospace',
    fontSize: 11,
  },
  closeModalBtn: {
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  closeModalText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
