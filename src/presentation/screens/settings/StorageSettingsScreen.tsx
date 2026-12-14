import React, { useState } from 'react';
import { View, StyleSheet, Text, TextInput, Modal } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useMemoryStore } from '../../../state/useMemoryStore';
import { useRoutinesStore } from '../../../state/useRoutinesStore';
import { useTheme, DesignTokens, Typography } from '../../../shared/theme';
import { SettingsRow, SettingsSection } from './SettingsList';
import { GlassSurface } from '../../../shared/ui/Glass/GlassSurface';
import { AppButton } from '../../components/AppButton';
import {
  writeVaultBackupToDocuments,
  restoreEncryptedVaultBackup,
  type EncryptedVaultFile,
} from '../../../engine/storage/VaultBackupService';
import { triggerHaptic } from '../../../shared/utils/haptics';

interface StorageSettingsScreenProps {
  onBack: () => void;
  onOpenMemory?: () => void;
}

export const StorageSettingsScreen: React.FC<StorageSettingsScreenProps> = ({
  onBack,
  onOpenMemory,
}) => {
  const theme = useTheme();
  const { profile, modelStorageBytes } = useLLMHealthStore();
  const { memories, addMemory } = useMemoryStore();
  const { routines, addRoutine } = useRoutinesStore();

  const [modalMode, setModalMode] = useState<'export' | 'import' | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [pendingImportJson, setPendingImportJson] = useState<EncryptedVaultFile | null>(null);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);

  const modelMb = Math.round(modelStorageBytes / (1024 * 1024));

  const handleOpenImport = async () => {
    triggerHaptic('selection');
    setBackupStatus(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const raw = await FileSystem.readAsStringAsync(picked.assets[0].uri);
      const parsed = JSON.parse(raw) as EncryptedVaultFile;
      setPendingImportJson(parsed);
      setPassphrase('');
      setModalMode('import');
    } catch (err) {
      setBackupStatus(err instanceof Error ? err.message : 'Could not read vault backup file.');
    }
  };

  const handleConfirmVaultAction = async () => {
    try {
      if (modalMode === 'export') {
        const path = await writeVaultBackupToDocuments(passphrase, { memories, routines });
        setBackupStatus(`Encrypted backup saved locally: ${path.split('/').pop()}`);
      } else if (modalMode === 'import' && pendingImportJson) {
        const restored = await restoreEncryptedVaultBackup(pendingImportJson, passphrase);
        let importedCount = 0;
        for (const mem of restored.memories) {
          await addMemory(mem.factText, mem.category, { scope: mem.scope, kind: mem.kind });
          importedCount += 1;
        }
        if (Array.isArray(restored.routines)) {
          for (const routine of restored.routines) {
            addRoutine({
              name: routine.name,
              description: routine.description,
              triggerPhrase: routine.triggerPhrase,
              enabled: routine.enabled,
              steps: routine.steps,
            });
          }
        }
        setBackupStatus(`Restored ${importedCount} memories from encrypted vault.`);
      }
      triggerHaptic('medium');
      setModalMode(null);
      setPassphrase('');
      setPendingImportJson(null);
    } catch (err) {
      setBackupStatus(err instanceof Error ? err.message : 'Vault operation failed.');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Storage"
        subtitle="Space used by your assistant"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <SettingsSection>
          <SettingsRow icon="cpu" title="AI model" value={`${modelMb} MB`} />
          <SettingsRow
            icon="database"
            title="Saved memories"
            value={`${memories.length}`}
            onPress={onOpenMemory}
          />
          <SettingsRow
            icon="hard-drive"
            title="Free device space"
            value={
              profile.storageAvailableMb !== null
                ? `${Math.round(profile.storageAvailableMb / 1024)} GB`
                : '-'
            }
            last
          />
        </SettingsSection>

        <SettingsSection title="Encrypted Local Backup">
          <SettingsRow
            icon="download"
            title="Export Encrypted Vault"
            value=".kyvanta"
            onPress={() => {
              triggerHaptic('selection');
              setPassphrase('');
              setBackupStatus(null);
              setModalMode('export');
            }}
          />
          <SettingsRow
            icon="database"
            title="Import Encrypted Vault"
            value="Offline"
            onPress={() => void handleOpenImport()}
            last
          />
        </SettingsSection>

        {backupStatus ? (
          <GlassSurface style={styles.statusCard}>
            <Text style={[styles.statusText, { color: theme.textSecondary }]}>{backupStatus}</Text>
          </GlassSurface>
        ) : null}
      </ScrollView>

      <Modal visible={modalMode !== null} transparent animationType="fade">
        <View style={[styles.modalOverlay, { backgroundColor: theme.glassOverlay }]}>
          <GlassSurface style={styles.modalCard}>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              {modalMode === 'export' ? 'Encrypt Local Backup' : 'Decrypt Vault Backup'}
            </Text>
            <Text style={[styles.modalSubtitle, { color: theme.textSecondary }]}>
              Enter a passphrase (minimum 6 characters). Keys never leave your device.
            </Text>
            <TextInput
              value={passphrase}
              onChangeText={setPassphrase}
              secureTextEntry
              placeholder="Vault passphrase"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.textPrimary, borderColor: theme.border }]}
            />
            <View style={styles.modalActions}>
              <View style={styles.modalBtn}>
                <AppButton
                  title="Cancel"
                  variant="secondary"
                  onPress={() => {
                    setModalMode(null);
                    setPassphrase('');
                  }}
                />
              </View>
              <View style={styles.modalBtn}>
                <AppButton
                  title={modalMode === 'export' ? 'Export' : 'Restore'}
                  onPress={() => void handleConfirmVaultAction()}
                  disabled={passphrase.length < 6}
                />
              </View>
            </View>
          </GlassSurface>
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
    padding: DesignTokens.spacing.md,
    paddingBottom: 100,
    gap: DesignTokens.spacing.md,
  },
  statusCard: {
    padding: DesignTokens.spacing.md,
  },
  statusText: {
    ...Typography.bodySmall,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: DesignTokens.spacing.lg,
  },
  modalCard: {
    padding: DesignTokens.spacing.lg,
    gap: DesignTokens.spacing.sm,
  },
  modalTitle: {
    ...Typography.cardTitle,
  },
  modalSubtitle: {
    ...Typography.bodySmall,
  },
  input: {
    ...Typography.body,
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.md,
    paddingHorizontal: DesignTokens.spacing.sm + 4,
    paddingVertical: DesignTokens.spacing.sm,
  },
  modalActions: {
    flexDirection: 'row',
    gap: DesignTokens.spacing.sm,
    marginTop: DesignTokens.spacing.xs,
  },
  modalBtn: {
    flex: 1,
  },
});
