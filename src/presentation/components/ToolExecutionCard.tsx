import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme, FontFamily, FontSizes, FontWeights } from '../../constants/DesignTokens';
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
    fontFamily: FontFamily.sans,
    color: '#101828',
    fontWeight: FontWeights.bold,
    fontSize: FontSizes.sub,
  },
  tierBadge: {
    fontFamily: FontFamily.sans,
    color: '#D97706',
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.semibold,
  },
  params: {
    color: '#475467',
    fontSize: FontSizes.sm,
    fontFamily: FontFamily.mono,
  },
  result: {
    fontFamily: FontFamily.sans,
    color: '#059669',
    fontSize: FontSizes.sm,
    marginTop: 4,
    fontWeight: FontWeights.medium,
  },
});
