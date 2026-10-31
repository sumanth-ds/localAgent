import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';

interface EmptyStateProps {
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
          activeOpacity={0.8}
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
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.cardBorder,
                  },
                ]}
                onPress={() => onSelectSuggestion?.(s)}
                activeOpacity={0.7}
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
    paddingHorizontal: DesignTokens.spacing.xl,
    paddingVertical: DesignTokens.spacing.xxl,
  },
  iconWrapper: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: DesignTokens.spacing.lg,
  },
  title: {
    ...Typography.sectionTitle,
    textAlign: 'center',
    marginBottom: DesignTokens.spacing.xs,
  },
  description: {
    ...Typography.secondary,
    textAlign: 'center',
    maxWidth: 280,
    marginBottom: DesignTokens.spacing.xl,
  },
  actionButton: {
    paddingHorizontal: DesignTokens.spacing.xl,
    paddingVertical: DesignTokens.spacing.md,
    borderRadius: DesignTokens.borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    ...Typography.bodyMedium,
  },
  suggestionsContainer: {
    width: '100%',
    marginTop: DesignTokens.spacing.xl,
    alignItems: 'center',
  },
  suggestionsLabel: {
    ...Typography.smallMeta,
    marginBottom: DesignTokens.spacing.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  chipsRow: {
    width: '100%',
    gap: DesignTokens.spacing.sm,
  },
  chip: {
    width: '100%',
    paddingVertical: DesignTokens.spacing.md,
    paddingHorizontal: DesignTokens.spacing.lg,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
  },
  chipText: {
    ...Typography.secondary,
    textAlign: 'left',
  },
});
