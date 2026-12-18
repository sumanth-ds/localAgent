import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import {
  useTheme,
  DesignTokens,
  FontFamily,
  FontSizes,
  FontWeights,
} from '../../shared/theme';
import { AppIcon } from './AppIcon';
import type { ToolInvocationRecord, ToolDisplayAction, ToolCardActionState } from '../../types/tools';

interface Props {
  record: ToolInvocationRecord;
  onToolAction?: (action: ToolDisplayAction) => void | Promise<void>;
}

function getCardStatusMeta(
  record: ToolInvocationRecord,
  theme: ReturnType<typeof useTheme>
): { label: string; color: string } {
  const effectiveState: ToolCardActionState =
    record.actionState ??
    (record.status === 'success'
      ? 'completed'
      : record.status === 'failed'
        ? 'failed'
        : record.status === 'rejected'
          ? 'cancelled'
          : record.status === 'approved'
            ? 'confirmed'
            : 'pending');

  switch (effectiveState) {
    case 'completed':
      return { label: 'Completed', color: theme.accentSecondary };
    case 'handed_off':
      return { label: 'Handed Off', color: theme.accentPrimary };
    case 'confirmed':
      return { label: 'Confirmed', color: theme.accentPrimary };
    case 'cancelled':
      return { label: 'Cancelled', color: theme.textMuted };
    case 'failed':
      return { label: 'Failed', color: theme.accentDanger };
    case 'pending':
    default:
      return { label: 'Pending', color: theme.accentWarning };
  }
}

export const ToolExecutionCard: React.FC<Props> = ({ record, onToolAction }) => {
  const theme = useTheme();
  const [isTriggering, setIsTriggering] = useState(false);
  const display = record.display;
  const statusMeta = getCardStatusMeta(record, theme);

  const detailAction = display?.actions.find(
    (action) =>
      action.type === display.kind ||
      (display.kind === 'contacts' && action.type === 'call') ||
      (display.kind === 'generic' && (action.type === 'rerun' || action.type === 'open'))
  );

  const triggerAction = async (action: ToolDisplayAction) => {
    if (!onToolAction || isTriggering) return;
    setIsTriggering(true);
    try {
      await onToolAction(action);
    } finally {
      setIsTriggering(false);
    }
  };

  const renderActionButtons = (): React.ReactElement[] => {
    if (!display || !display.actions || display.actions.length === 0) return [];

    return display.actions.map((action, idx) => (
      <TouchableOpacity
        key={`${action.type}-${idx}`}
        style={[
          styles.actionButton,
          { backgroundColor: theme.surface, borderColor: theme.border },
          isTriggering && styles.disabledControl,
        ]}
        disabled={isTriggering}
        accessibilityRole="button"
        accessibilityLabel={action.label}
        accessibilityHint="Triggers this tool action according to your confirmation settings"
        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
        onPress={() => void triggerAction(action)}
      >
        <Text style={[styles.actionText, { color: theme.textPrimary }]}>{action.label}</Text>
      </TouchableOpacity>
    ));
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.glassTintSecondary,
          borderColor: theme.glassBorderStrong,
          borderLeftColor: statusMeta.color,
          overflow: 'hidden',
        },
      ]}
      accessibilityLabel={display ? `${display.title} tool execution` : 'Tool execution'}
    >
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: StyleSheet.hairlineWidth * 2,
          backgroundColor: theme.glassHighlight,
        }}
      />
      <View style={styles.header}>
        <Text style={[styles.toolName, { color: theme.textPrimary }]} numberOfLines={1}>
          {display?.title || record.toolName}
        </Text>
        <View style={styles.badgesRow}>
          <View style={[styles.statusPill, { backgroundColor: theme.surface, borderColor: statusMeta.color }]}>
            <Text style={[styles.statusPillText, { color: statusMeta.color }]}>{statusMeta.label}</Text>
          </View>
          <Text style={[styles.tierBadge, { color: theme.textMuted }]}>
            Tier {record.securityTier}
          </Text>
        </View>
      </View>

      {display && display.details && display.details.length > 0 && (
        <View style={styles.detailsSection}>
          {display.details.map((detail, i) => {
            const matchedAction =
              (detail.actionType
                ? display.actions.find((a) => a.type === detail.actionType)
                : undefined) ??
              (/^(contact|phone|target)$/i.test(detail.label) ? detailAction : undefined);

            if (matchedAction) {
              return (
                <TouchableOpacity
                  key={`${detail.label}-${i}`}
                  style={[styles.detailButton, isTriggering && styles.disabledControl]}
                  disabled={isTriggering}
                  accessibilityRole="button"
                  accessibilityLabel={`${matchedAction.label}: ${detail.value}`}
                  accessibilityHint="Triggers this action according to your confirmation settings"
                  onPress={() => void triggerAction(matchedAction)}
                >
                  <View style={styles.interactiveDetailRow}>
                    <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>
                      {detail.label}:{' '}
                    </Text>
                    <Text style={[styles.detailLink, { color: theme.accentPrimary }]} numberOfLines={1}>
                      {detail.value}
                    </Text>
                    <AppIcon name="chevron-right" size={14} color={theme.accentPrimary} />
                  </View>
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

      {record.actionStatusMessage ? (
        <Text style={[styles.result, { color: statusMeta.color }]} numberOfLines={2}>
          {record.actionStatusMessage}
        </Text>
      ) : null}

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
    alignItems: 'center',
    gap: DesignTokens.spacing.xs,
    marginBottom: DesignTokens.spacing.xs,
  },
  toolName: {
    fontFamily: FontFamily.sans,
    fontWeight: FontWeights.bold,
    fontSize: FontSizes.sub,
    flex: 1,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.xs,
  },
  statusPill: {
    borderWidth: 1,
    borderRadius: DesignTokens.borderRadius.full,
    paddingHorizontal: DesignTokens.spacing.sm,
    paddingVertical: 2,
  },
  statusPillText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.semibold,
  },
  tierBadge: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.semibold,
  },
  detailsSection: {
    marginVertical: DesignTokens.spacing.xs,
  },
  detailValue: {
    fontFamily: FontFamily.mono,
    fontSize: FontSizes.xs,
    marginBottom: DesignTokens.spacing.xs,
  },
  detailButton: {
    minHeight: 48,
    justifyContent: 'center',
  },
  interactiveDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.xs,
  },
  detailLabel: {
    fontFamily: FontFamily.mono,
    fontSize: FontSizes.xs,
  },
  detailLink: {
    fontFamily: FontFamily.mono,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.semibold,
    textDecorationLine: 'underline',
    flexShrink: 1,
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
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledControl: {
    opacity: 0.55,
  },
  actionText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.medium,
    textAlign: 'center',
  },
  result: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    marginTop: DesignTokens.spacing.xs,
    fontWeight: FontWeights.medium,
  },
});
