import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../constants/DesignTokens';
import type { ToolInvocationRecord } from '../../types/tools';

interface Props {
  record: ToolInvocationRecord;
}

export const ToolExecutionCard: React.FC<Props> = ({ record }) => {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surfaceElevated, borderLeftColor: theme.accentWarning }]}>
      <View style={styles.header}>
        <Text style={[styles.toolName, { color: theme.textPrimary }]}>🛠️ {record.toolName}</Text>
        <Text style={[styles.tierBadge, { color: theme.accentWarning }]}>Tier {record.securityTier}</Text>
      </View>
      <Text style={[styles.params, { color: theme.textSecondary }]}>{JSON.stringify(record.parameters)}</Text>
      {record.result && (
        <Text style={[styles.result, { color: theme.accentSecondary }]}>Result: {JSON.stringify(record.result)}</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#D97706',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  toolName: {
    color: '#101828',
    fontWeight: '700',
    fontSize: 13,
  },
  tierBadge: {
    color: '#D97706',
    fontSize: 11,
    fontWeight: '600',
  },
  params: {
    color: '#475467',
    fontSize: 12,
    fontFamily: 'monospace',
  },
  result: {
    color: '#059669',
    fontSize: 12,
    marginTop: 4,
    fontWeight: '500',
  },
});
