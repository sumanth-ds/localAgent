import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Switch,
  TouchableOpacity,
  Alert,
  Modal,
} from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { usePrivacyAuditStore } from '../../../state/usePrivacyAuditStore';
import { useMemoryStore } from '../../../state/useMemoryStore';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsRow, SettingsSection } from './SettingsList';

interface PrivacySecuritySettingsScreenProps {
  onBack: () => void;
}

export const PrivacySecuritySettingsScreen: React.FC<PrivacySecuritySettingsScreenProps> = ({
  onBack,
}) => {
  const theme = useTheme();
  const { totalBytesEgress, auditEvents, clearLogs, exportAuditJson } = usePrivacyAuditStore();
  const { clearAll: clearMemories } = useMemoryStore();
  const { config, updateConfig } = useSettingsStore();

  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [exportedJson, setExportedJson] = useState('');

  const handleExport = () => {
    const json = exportAuditJson();
    setExportedJson(json);
    setExportModalVisible(true);
  };

  const handleShredData = () => {
    Alert.alert(
      'Cryptographic Data Shredding',
      'This removes saved memories and their secure storage key, along with privacy logs. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Shred All Data',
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
        subtitle="Zero-egress verification, audit trails & security gates"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <SettingsSection title="Privacy">
          <SettingsRow icon="shield" title="Data sent to the network" description="Recorded by the app’s privacy monitor" value={`${totalBytesEgress} bytes`} />
          <SettingsRow icon="shield" title="Biometric confirmation" description="Ask for fingerprint or face unlock for sensitive actions" right={<Switch value={config.tier3RequireBiometric} onValueChange={(val) => updateConfig({ tier3RequireBiometric: val })} thumbColor={config.tier3RequireBiometric ? theme.accentPrimary : '#666'} trackColor={{ false: '#333', true: theme.activeTabBg }} />} last />
        </SettingsSection>
        <SettingsSection title="Action safety">
          <SettingsRow icon="check-circle" title="Read-only actions" description="Battery and device status checks" value="Run directly" />
          <SettingsRow icon="refresh" title="Reversible actions" description="Actions such as turning on the flashlight" value="Undo available" />
          <SettingsRow icon="shield" title="Sensitive actions" description="Deleting data or making important changes" value="Confirmation required" last />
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
                Audit Trail Export (DOC-DAT-007)
              </Text>
              <ScrollView style={styles.modalScroll}>
                <Text style={styles.modalCode}>{exportedJson}</Text>
              </ScrollView>
              <TouchableOpacity
                style={[styles.closeModalBtn, { backgroundColor: theme.accentPrimary }]}
                onPress={() => setExportModalVisible(false)}
              >
                <Text style={styles.closeModalText}>Close</Text>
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
  meterCard: {
    backgroundColor: '#064E3B',
    borderColor: '#059669',
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
    marginBottom: 16,
  },
  meterLabel: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  meterValue: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '900',
    marginVertical: 4,
  },
  meterSub: {
    color: '#D1FAE5',
    fontSize: 12,
    textAlign: 'center',
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  cardHeader: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  cardExplainer: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  tierItem: {
    paddingVertical: 4,
  },
  tierHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  tierTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  tierBadge: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  tierDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  divider: {
    height: 1,
    marginVertical: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  rowSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  auditBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  auditBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  shredBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  shredBtnText: {
    color: '#EF4444',
    fontSize: 12,
    fontWeight: '700',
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
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
