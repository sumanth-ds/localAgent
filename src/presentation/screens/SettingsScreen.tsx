import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Switch, Alert } from 'react-native';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useMemoryStore } from '../../state/useMemoryStore';
import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';
import { DesignTokens } from '../../constants/DesignTokens';
import { isExpoGo } from '../../engine/ai/RuntimeFactory';

export const SettingsScreen: React.FC = () => {
  const { hardwareTier, config, updateConfig, setOnboarded } = useSettingsStore();
  const { memories, clearAll: clearMemories } = useMemoryStore();
  const { clearLogs } = usePrivacyAuditStore();
  const [zeroEgress, setZeroEgress] = useState(config.zeroEgressStrict);

  const handleToggleZeroEgress = (val: boolean) => {
    setZeroEgress(val);
    updateConfig({ zeroEgressStrict: val });
  };

  const handleRelaunchOnboarding = () => {
    setOnboarded(false);
  };

  const handlePurgeAllData = () => {
    clearMemories();
    clearLogs();
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>System Settings</Text>
      <Text style={styles.subtitle}>Hardware qualification & local runtime engine</Text>

      {/* Runtime Environment */}
      <View style={styles.section}>
        <Text style={styles.sectionHeader}>Runtime Environment</Text>
        <Text style={styles.row}>Mode: {isExpoGo ? 'Expo Go Simulation (v58.0.5)' : 'Expo Development Build (NDK)'}</Text>
        <Text style={styles.row}>Framework: Expo SDK 58.0.0 (New Architecture)</Text>
        <Text style={styles.row}>Hardware Tier: {hardwareTier}</Text>
        <Text style={styles.row}>Inference Threads: 4 ARM Performance Cores</Text>
        <Text style={styles.row}>Execution Sandbox: Local Process Isolation</Text>
      </View>

      {/* Security Policies */}
      <View style={styles.section}>
        <Text style={styles.sectionHeader}>Security Policies</Text>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowLabel}>Zero Egress Firewall</Text>
            <Text style={styles.rowSubLabel}>Block all outbound socket & HTTP connections</Text>
          </View>
          <Switch
            value={zeroEgress}
            onValueChange={handleToggleZeroEgress}
            thumbColor={zeroEgress ? DesignTokens.colors.accentPrimary : '#666'}
            trackColor={{ false: '#333', true: '#1A365D' }}
          />
        </View>
        <View style={styles.divider} />
        <Text style={styles.row}>Tier 1 Safe Read Tools: Auto-Execute</Text>
        <Text style={styles.row}>Tier 2 Reversible State Tools: Snackback Undo (5s)</Text>
        <Text style={styles.row}>Tier 3 Critical Tools: Interactive Confirmation Modal</Text>
      </View>

      {/* Storage & Privacy Controls */}
      <View style={styles.section}>
        <Text style={styles.sectionHeader}>Data & Privacy Management</Text>
        <Text style={styles.row}>Stored Memories: {memories.length} items</Text>
        <Text style={styles.row}>Model Weights: Stored locally in sandbox</Text>
        <TouchableOpacity
          style={styles.dangerButton}
          onPress={handlePurgeAllData}
          accessibilityRole="button"
          accessibilityLabel="Purge all local memories and audit logs"
        >
          <Text style={styles.dangerButtonText}>Purge Memories & Audit Logs</Text>
        </TouchableOpacity>
      </View>

      {/* Onboarding Control */}
      <View style={styles.section}>
        <Text style={styles.sectionHeader}>App Experience</Text>
        <Text style={styles.description}>
          Re-run the first-time setup flow to inspect hardware qualification, permission granting, and model selection.
        </Text>
        <TouchableOpacity
          style={styles.actionButton}
          onPress={handleRelaunchOnboarding}
          accessibilityRole="button"
          accessibilityLabel="Re-launch First-Time Onboarding"
        >
          <Text style={styles.actionButtonText}>Re-launch First-Time Onboarding</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.footer}>Local Private AI Voice Assistant v1.0.0 • Offline-Default</Text>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DesignTokens.colors.backgroundDark,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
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
    marginBottom: 10,
  },
  row: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 13,
    marginBottom: 6,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  rowLabel: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  rowSubLabel: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: DesignTokens.colors.borderDark,
    marginVertical: 10,
  },
  description: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  actionButton: {
    backgroundColor: DesignTokens.colors.accentPrimary,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  actionButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  dangerButton: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderColor: DesignTokens.colors.error,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  dangerButtonText: {
    color: DesignTokens.colors.error,
    fontSize: 13,
    fontWeight: '600',
  },
  footer: {
    textAlign: 'center',
    color: DesignTokens.colors.textMuted,
    fontSize: 11,
    marginTop: 10,
  },
});
