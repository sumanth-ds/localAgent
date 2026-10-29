import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { DesignTokens } from '../../constants/DesignTokens';
import type { ToolInvocationRecord } from '../../types/tools';

interface Props {
  record: ToolInvocationRecord;
}

export const ToolExecutionCard: React.FC<Props> = ({ record }) => {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.toolName}>🛠️ {record.toolName}</Text>
        <Text style={styles.tierBadge}>Tier {record.securityTier}</Text>
      </View>
      <Text style={styles.params}>{JSON.stringify(record.parameters)}</Text>
      {record.result && (
        <Text style={styles.result}>Result: {JSON.stringify(record.result)}</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: DesignTokens.colors.surfaceElevated,
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
    borderLeftWidth: 3,
    borderLeftColor: DesignTokens.colors.accentWarning,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  toolName: {
    color: DesignTokens.colors.textPrimary,
    fontWeight: '700',
    fontSize: 13,
  },
  tierBadge: {
    color: DesignTokens.colors.accentWarning,
    fontSize: 11,
    fontWeight: '600',
  },
  params: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 12,
    fontFamily: 'monospace',
  },
  result: {
    color: DesignTokens.colors.accentSecondary,
    fontSize: 12,
    marginTop: 4,
    fontWeight: '500',
  },
});
