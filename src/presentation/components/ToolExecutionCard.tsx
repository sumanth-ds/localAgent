import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme, DesignTokens, FontFamily, FontSizes, FontWeights } from '../../shared/theme';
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
    backgroundColor: DesignTokens.colors.surfaceElevated,
    borderRadius: DesignTokens.borderRadius.sm,
    padding: DesignTokens.spacing.sm,
    marginTop: DesignTokens.spacing.sm,
    borderLeftWidth: 3,
    borderLeftColor: DesignTokens.colors.accentWarning,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  toolName: {
    fontFamily: FontFamily.sans,
    color: DesignTokens.colors.textPrimary,
    fontWeight: FontWeights.bold,
    fontSize: FontSizes.sub,
  },
  tierBadge: {
    fontFamily: FontFamily.sans,
    color: DesignTokens.colors.accentWarning,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.semibold,
  },
  params: {
    color: DesignTokens.colors.textSecondary,
    fontSize: FontSizes.sm,
    fontFamily: FontFamily.mono,
  },
  result: {
    fontFamily: FontFamily.sans,
    color: DesignTokens.colors.accentSecondary,
    fontSize: FontSizes.sm,
    marginTop: 4,
    fontWeight: FontWeights.medium,
  },
});
