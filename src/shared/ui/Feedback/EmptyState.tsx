import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme, Typography, DesignTokens } from '../../theme';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  suggestions?: string[];
  onSelectSuggestion?: (text: string) => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  suggestions,
  onSelectSuggestion,
}) => {
  const theme = useTheme();

  return (
    <View style={styles.container}>
      {icon && (
        <View style={[styles.iconWrapper, { backgroundColor: theme.surfaceElevated }]}>
          {icon}
        </View>
      )}
      <Text style={[styles.title, { color: theme.textPrimary }]}>{title}</Text>
      <Text style={[styles.description, { color: theme.textSecondary }]}>{description}</Text>

      {actionLabel && onAction && (
        <TouchableOpacity
          style={[styles.actionButton, { backgroundColor: theme.accentPrimary }]}
          onPress={onAction}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={[styles.actionText, { color: theme.primaryActionText }]}>{actionLabel}</Text>
        </TouchableOpacity>
      )}

      {suggestions && suggestions.length > 0 && (
        <View style={styles.suggestionsContainer}>
          <Text style={[styles.suggestionsLabel, { color: theme.textMuted }]}>
            Try asking
          </Text>
          <View style={styles.chipsRow}>
            {suggestions.map((s, idx) => (
              <TouchableOpacity
                key={idx}
                style={[
                  styles.chip,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
                onPress={() => onSelectSuggestion?.(s)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Suggestion: ${s}`}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={[styles.chipText, { color: theme.textPrimary }]}>{s}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingVertical: DesignTokens.spacing.xl,
  },
  iconWrapper: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: DesignTokens.spacing.md,
  },
  title: {
    ...Typography.title,
    textAlign: 'center',
    marginBottom: DesignTokens.spacing.xs,
  },
  description: {
    ...Typography.secondary,
    textAlign: 'center',
    maxWidth: 300,
    marginBottom: DesignTokens.spacing.lg,
  },
  actionButton: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingVertical: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  actionText: {
    ...Typography.button,
  },
  suggestionsContainer: {
    width: '100%',
    marginTop: DesignTokens.spacing.lg,
    alignItems: 'center',
  },
  suggestionsLabel: {
    ...Typography.caption,
    marginBottom: DesignTokens.spacing.sm,
    textTransform: 'uppercase',
  },
  chipsRow: {
    width: '100%',
    gap: DesignTokens.spacing.sm,
  },
  chip: {
    width: '100%',
    paddingVertical: DesignTokens.spacing.md,
    paddingHorizontal: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    minHeight: 44,
    justifyContent: 'center',
  },
  chipText: {
    ...Typography.secondary,
    textAlign: 'left',
  },
});
