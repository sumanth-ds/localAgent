import React from 'react';
import { View, StyleSheet } from 'react-native';
import { SettingsHeader } from './SettingsHeader';
import { MemoryScreen } from '../MemoryScreen';
import { useTheme } from '../../../constants/DesignTokens';

interface MemorySettingsScreenProps {
  onBack: () => void;
}

export const MemorySettingsScreen: React.FC<MemorySettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Memory Vault"
        subtitle="Encrypted on device. Review and control saved memories."
        onBack={onBack}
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
