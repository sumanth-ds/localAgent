import React from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert } from 'react-native';
import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';
import { useMemoryStore } from '../../state/useMemoryStore';
import { DesignTokens } from '../../constants/DesignTokens';

export const PrivacyDashboardScreen: React.FC = () => {
  const { totalBytesEgress, auditEvents, clearLogs } = usePrivacyAuditStore();
  const { clearAll } = useMemoryStore();

  const handlePurgeAll = () => {
    Alert.alert(
      'Emergency Data Shredding',
      'This will cryptographically erase all local conversations, memories, and audit logs. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Erase All Data',
          style: 'destructive',
          onPress: () => {
            clearAll();
            clearLogs();
            Alert.alert('Data Shredded', 'All records have been permanently wiped from internal storage.');
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Privacy Dashboard</Text>
      <Text style={styles.subtitle}>Verifiable Zero-Egress On-Device Security Monitor</Text>

      <View style={styles.meterCard}>
        <Text style={styles.meterLabel}>TOTAL CLOUD EGRESS</Text>
        <Text style={styles.meterValue}>{totalBytesEgress} Bytes</Text>
        <Text style={styles.meterSubtext}>100% of reasoning, voice & memories remain on device</Text>
      </View>

      <TouchableOpacity style={styles.purgeBtn} onPress={handlePurgeAll}>
        <Text style={styles.purgeBtnText}>🚨 Shred All Memories & Local Data</Text>
      </TouchableOpacity>

      <Text style={styles.logTitle}>Device Audit Trail</Text>
      <FlatList
        data={auditEvents}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.logItem}>
            <Text style={styles.logType}>{item.type}</Text>
            <Text style={styles.logDesc}>{item.description}</Text>
            <Text style={styles.logTime}>{new Date(item.timestamp).toLocaleTimeString()}</Text>
          </View>
        )}
      />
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
    marginBottom: 16,
  },
  meterCard: {
    backgroundColor: '#064E3B',
    borderColor: '#059669',
    borderWidth: 1,
    borderRadius: 12,
    padding: 18,
    alignItems: 'center',
    marginBottom: 14,
  },
  meterLabel: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  meterValue: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '900',
    marginVertical: 4,
  },
  meterSubtext: {
    color: '#D1FAE5',
    fontSize: 12,
  },
  purgeBtn: {
    backgroundColor: DesignTokens.colors.surfaceElevated,
    borderColor: DesignTokens.colors.accentDanger,
    borderWidth: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 18,
  },
  purgeBtnText: {
    color: DesignTokens.colors.accentDanger,
    fontWeight: '700',
    fontSize: 13,
  },
  logTitle: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  logItem: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 6,
  },
  logType: {
    color: DesignTokens.colors.accentPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  logDesc: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 12,
    marginVertical: 2,
  },
  logTime: {
    color: DesignTokens.colors.textMuted,
    fontSize: 10,
  },
});
