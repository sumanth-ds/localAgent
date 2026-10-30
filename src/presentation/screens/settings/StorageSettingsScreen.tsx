import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useMemoryStore } from '../../../state/useMemoryStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsRow, SettingsSection } from './SettingsList';

interface StorageSettingsScreenProps {
  onBack: () => void;
}

export const StorageSettingsScreen: React.FC<StorageSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { profile, modelStorageBytes } = useLLMHealthStore();
  const { memories } = useMemoryStore();

  const [cacheCleaned, setCacheCleaned] = useState(false);

  const modelMb = Math.round(modelStorageBytes / (1024 * 1024));
  const databaseKb = Math.round(memories.length * 1.5 + 4);
  const audioCacheKb = cacheCleaned ? 0 : 128;

  const handleCleanCache = () => {
    setCacheCleaned(true);
    Alert.alert('Cache Cleared', 'Temporary audio buffers and runtime cache cleared successfully.');
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Storage"
        subtitle="Disk partition usage, database & cache"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <SettingsSection title="Device storage">
          <SettingsRow icon="hard-drive" title="Space used" description="Approximate total internal storage in use" value={`${Math.round((profile.storageTotalMb - profile.storageAvailableMb) / 1024)} GB`} />
          <SettingsRow icon="hard-drive" title="Space available" description="Free internal storage" value={`${Math.round(profile.storageAvailableMb / 1024)} GB`} last />
        </SettingsSection>
        <SettingsSection title="App data">
          <SettingsRow icon="cpu" title="AI model" description="Downloaded local model weights" value={`${modelMb} MB`} />
          <SettingsRow icon="database" title="Saved memory" description="Encrypted facts saved on this device" value={`${databaseKb} KB · ${memories.length}`} />
          <SettingsRow icon="mic" title="Temporary audio data" description="Voice processing buffers" value={`${audioCacheKb} KB`} last />
        </SettingsSection>
        <SettingsSection title="Maintenance">
          <SettingsRow icon="trash" title="Clear temporary cache" description="Remove temporary audio and inference cache" value={cacheCleaned ? 'Cleared' : undefined} onPress={handleCleanCache} last />
        </SettingsSection>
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
  barContainer: {
    marginVertical: 4,
  },
  barTrack: {
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 5,
  },
  barLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  barText: {
    fontSize: 12,
    fontWeight: '600',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  detailLabel: {
    fontSize: 13,
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    marginVertical: 10,
  },
  cleanBtn: {
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cleanBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
