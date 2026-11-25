import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import {
  useTheme,
  DesignTokens,
  FontFamily,
  FontSizes,
  FontWeights,
} from '../../shared/theme';
import type { ToolInvocationRecord, ToolDisplayAction } from '../../types/tools';

interface Props {
  record: ToolInvocationRecord;
  onToolAction?: (action: ToolDisplayAction) => void;
}

export const ToolExecutionCard: React.FC<Props> = ({ record, onToolAction }) => {
  const theme = useTheme();
  const display = record.display;
  const detailAction = display?.actions.find(
    (action) =>
      action.type === display.kind ||
      (display.kind === 'contacts' && action.type === 'call')
  );

  const renderActionButtons = (): React.ReactElement[] => {
    if (!display || !display.actions || display.actions.length === 0) return [];

    return display.actions.map((action, idx) => (
      <TouchableOpacity
        key={`${action.type}-${idx}`}
        style={styles.actionButton}
        accessibilityRole="button"
        accessibilityLabel={action.label}
        accessibilityHint="Review the action details and confirm before continuing"
        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
        onPress={() => onToolAction?.(action)}
      >
        <Text style={[styles.actionText, { color: theme.textPrimary }]}>{action.label}</Text>
      </TouchableOpacity>
    ));
  };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surfaceElevated, borderLeftColor: theme.accentWarning },
      ]}
      accessibilityLabel={display ? `${display.title} tool execution` : 'Tool execution'}
    >
      <View style={styles.header}>
        <Text style={[styles.toolName, { color: theme.textPrimary }]}>{record.toolName}</Text>
        <Text style={[styles.tierBadge, { color: theme.accentWarning }]}>
          Tier {record.securityTier}
        </Text>
      </View>

      {display && display.details && display.details.length > 0 && (
        <View style={styles.detailsSection}>
          {display.details.map((detail, i) => {
            const isContactTarget = /^(contact|phone)$/i.test(detail.label);
            if (isContactTarget && detailAction) {
              return (
                <TouchableOpacity
                  key={`${detail.label}-${i}`}
                  style={styles.detailButton}
                  accessibilityRole="button"
                  accessibilityLabel={`${detailAction.label}: ${detail.value}`}
                  accessibilityHint="Opens an on-screen confirmation before continuing"
                  onPress={() => onToolAction?.(detailAction)}
                >
                  <Text style={[styles.detailValue, { color: theme.textSecondary }]}>
                    {detail.label}: {detail.value}
                  </Text>
                </TouchableOpacity>
              );
            }
            return (
              <Text key={`${detail.label}-${i}`} style={[styles.detailValue, { color: theme.textSecondary }]}>
                {detail.label}: {detail.value}
              </Text>
            );
          })}
        </View>
      )}

      {record.result && (
        <Text style={[styles.result, { color: theme.accentSecondary }]} numberOfLines={3}>
          Result: {JSON.stringify(record.result)}
        </Text>
      )}

      {display && display.actions && display.actions.length > 0 && (
        <View style={styles.actionRow}>{renderActionButtons()}</View>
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
    marginBottom: DesignTokens.spacing.xs,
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
  detailsSection: {
    marginVertical: DesignTokens.spacing.xs,
  },
  detailValue: {
    fontFamily: FontFamily.mono,
    color: DesignTokens.colors.textSecondary,
    fontSize: FontSizes.xs,
    marginBottom: DesignTokens.spacing.xs,
  },
  detailButton: {
    minHeight: 48,
    justifyContent: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: DesignTokens.spacing.sm,
  },
  actionButton: {
    flex: 1,
    minHeight: 48,
    marginRight: DesignTokens.spacing.xs,
    marginBottom: DesignTokens.spacing.xs,
    paddingVertical: DesignTokens.spacing.xs,
    paddingHorizontal: DesignTokens.spacing.sm,
    borderRadius: DesignTokens.borderRadius.sm,
    backgroundColor: DesignTokens.colors.surfaceDark,
  },
  actionText: {
    fontFamily: FontFamily.sans,
    color: DesignTokens.colors.textPrimary,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.medium,
    textAlign: 'center',
  },
  result: {
    fontFamily: FontFamily.sans,
    color: DesignTokens.colors.accentSecondary,
    fontSize: FontSizes.sm,
    marginTop: DesignTokens.spacing.xs,
    fontWeight: FontWeights.medium,
  },
});
