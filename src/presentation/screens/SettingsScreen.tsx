import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useSettingsStore } from '../../state/useSettingsStore';
import { DesignTokens } from '../../constants/DesignTokens';
import { isExpoGo } from '../../engine/ai/RuntimeFactory';

export const SettingsScreen: React.FC = () => {
  const { hardwareTier, config } = useSettingsStore();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>System Settings</Text>
      <Text style={styles.subtitle}>Hardware qualification & local runtime engine</Text>

      <View style={styles.section}>
        <Text style={styles.sectionHeader}>Runtime Environment</Text>
        <Text style={styles.row}>Mode: {isExpoGo ? 'Expo Go Simulation (v58.0.5)' : 'Expo Development Build (NDK)'}</Text>
        <Text style={styles.row}>Framework: Expo SDK 58.0.0 (New Architecture)</Text>
        <Text style={styles.row}>Hardware Tier: {hardwareTier}</Text>
        <Text style={styles.row}>Inference Threads: 4 ARM Performance Cores</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionHeader}>Security Policies</Text>
        <Text style={styles.row}>Zero Egress Firewall: {config.zeroEgressStrict ? 'STRICT' : 'OFF'}</Text>
        <Text style={styles.row}>Tier 2 Reversible Tools: Auto-Approve</Text>
        <Text style={styles.row}>Tier 3 High Risk Tools: Biometric / Interactive Confirm</Text>
      </View>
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
    marginBottom: 20,
  },
  section: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    marginBottom: 14,
  },
  sectionHeader: {
    color: DesignTokens.colors.accentPrimary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  row: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 13,
    marginBottom: 6,
  },
});
