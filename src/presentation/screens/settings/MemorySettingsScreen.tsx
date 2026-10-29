import React from 'react';
import { View, StyleSheet } from 'react-native';
import { SettingsHeader } from './SettingsHeader';
import { MemoryScreen } from '../MemoryScreen';
import { useTheme } from '../../../constants/DesignTokens';
import { useMemoryStore } from '../../../state/useMemoryStore';

interface MemorySettingsScreenProps {
  onBack: () => void;
}

export const MemorySettingsScreen: React.FC<MemorySettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const memoriesCount = useMemoryStore((s) => s.memories.length);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Memory Vault"
        subtitle="Private encrypted declarative facts"
        onBack={onBack}
        actionBadge={`${memoriesCount} FACTS`}
      />
      <View style={styles.body}>
        <MemoryScreen />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  body: {
    flex: 1,
  },
});
