import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Switch } from 'react-native';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useMemoryStore } from '../../state/useMemoryStore';
import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';
import { DesignTokens } from '../../constants/DesignTokens';
import { isExpoGo } from '../../engine/ai/RuntimeFactory';
import { MemoryScreen } from './MemoryScreen';
import { ModelManagerScreen } from './ModelManagerScreen';
import { PrivacyDashboardScreen } from './PrivacyDashboardScreen';

export type SettingsSubTab = 'config' | 'memory' | 'models' | 'privacy';

interface SettingsScreenProps {
  initialSubTab?: SettingsSubTab;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ initialSubTab = 'config' }) => {
  const [subTab, setSubTab] = useState<SettingsSubTab>(initialSubTab);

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

  const renderConfigSection = () => (
    <ScrollView style={styles.scrollArea} contentContainerStyle={styles.content}>
      <Text style={styles.title}>System Configuration</Text>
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

  return (
    <View style={styles.container}>
      {/* Top Navigation Segment Bar for Settings Hub */}
      <View style={styles.segmentBar}>
        <TouchableOpacity
          style={[styles.segmentBtn, subTab === 'config' && styles.segmentBtnActive]}
          onPress={() => setSubTab('config')}
        >
          <Text style={[styles.segmentText, subTab === 'config' && styles.segmentTextActive]}>
            ⚙️ Config
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, subTab === 'memory' && styles.segmentBtnActive]}
          onPress={() => setSubTab('memory')}
        >
          <Text style={[styles.segmentText, subTab === 'memory' && styles.segmentTextActive]}>
            🧠 Memory
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, subTab === 'models' && styles.segmentBtnActive]}
          onPress={() => setSubTab('models')}
        >
          <Text style={[styles.segmentText, subTab === 'models' && styles.segmentTextActive]}>
            📦 Models
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, subTab === 'privacy' && styles.segmentBtnActive]}
          onPress={() => setSubTab('privacy')}
        >
          <Text style={[styles.segmentText, subTab === 'privacy' && styles.segmentTextActive]}>
            🛡️ Privacy
          </Text>
        </TouchableOpacity>
      </View>

      {/* Sub-view Content */}
      <View style={styles.subViewContainer}>
        {subTab === 'config' && renderConfigSection()}
        {subTab === 'memory' && <MemoryScreen />}
        {subTab === 'models' && <ModelManagerScreen />}
        {subTab === 'privacy' && <PrivacyDashboardScreen />}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DesignTokens.colors.backgroundDark,
  },
  segmentBar: {
    flexDirection: 'row',
    backgroundColor: DesignTokens.colors.surfaceDark,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: DesignTokens.colors.borderDark,
    gap: 6,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  segmentBtnActive: {
    backgroundColor: DesignTokens.colors.accentPrimary,
  },
  segmentText: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  subViewContainer: {
    flex: 1,
  },
  scrollArea: {
    flex: 1,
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
    fontSize: 13,
    color: DesignTokens.colors.textMuted,
    marginBottom: 16,
  },
  section: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
  },
  sectionHeader: {
    fontSize: 14,
    fontWeight: '700',
    color: DesignTokens.colors.accentPrimary,
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  row: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 13,
    marginBottom: 8,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowLabel: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  rowSubLabel: {
    color: DesignTokens.colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: DesignTokens.colors.borderDark,
    marginVertical: 12,
  },
  dangerButton: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderColor: DesignTokens.colors.error,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  dangerButtonText: {
    color: DesignTokens.colors.error,
    fontSize: 13,
    fontWeight: '700',
  },
  actionButton: {
    backgroundColor: 'rgba(99, 102, 241, 0.15)',
    borderColor: DesignTokens.colors.accentPrimary,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  actionButtonText: {
    color: DesignTokens.colors.accentPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  description: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  footer: {
    textAlign: 'center',
    color: DesignTokens.colors.textMuted,
    fontSize: 11,
    marginTop: 12,
  },
});
