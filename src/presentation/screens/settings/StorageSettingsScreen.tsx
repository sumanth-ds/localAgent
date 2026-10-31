import React from 'react';
import { View, StyleSheet } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useMemoryStore } from '../../../state/useMemoryStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsRow, SettingsSection } from './SettingsList';

interface StorageSettingsScreenProps {
  onBack: () => void;
  onOpenMemory?: () => void;
}

export const StorageSettingsScreen: React.FC<StorageSettingsScreenProps> = ({ onBack, onOpenMemory }) => {
  const theme = useTheme();
  const { profile, modelStorageBytes } = useLLMHealthStore();
  const { memories } = useMemoryStore();

  const modelMb = Math.round(modelStorageBytes / (1024 * 1024));

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Storage"
        subtitle="Space used by your assistant"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <SettingsSection title="Device storage">
          <SettingsRow icon="cpu" title="AI model" description="Downloaded model" value={`${modelMb} MB`} />
          <SettingsRow
            icon="database"
            title="Saved memories"
            description="Items stored on this device"
            value={`${memories.length}`}
            onPress={onOpenMemory}
          />
          <SettingsRow
            icon="hard-drive"
            title="Free device space"
            value={profile.storageAvailableMb !== null ? `${Math.round(profile.storageAvailableMb / 1024)} GB` : '-'}
            last
          />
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
});
