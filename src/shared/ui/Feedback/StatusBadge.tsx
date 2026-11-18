import React from 'react';
import { View, Text, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { useTheme, borderRadius, spacing, DesignTokens } from '../../theme';
import { Typography } from '../../theme/typography';

export type StatusBadgeVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface StatusBadgeProps {
  label: string;
  variant?: StatusBadgeVariant;
  style?: ViewStyle;
  textStyle?: TextStyle;
  dot?: boolean;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  variant = 'neutral',
  style,
  textStyle,
  dot = false,
}) => {
  const theme = useTheme();

  const getColors = () => {
    switch (variant) {
      case 'success':
        return {
          bg: theme.isDark ? 'rgba(16, 185, 129, 0.15)' : DesignTokens.colors.badge.successBgLight,
          border: theme.isDark ? 'rgba(16, 185, 129, 0.3)' : DesignTokens.colors.badge.successBorderLight,
          text: theme.accentSecondary,
        };
      case 'warning':
        return {
          bg: theme.isDark ? 'rgba(245, 158, 11, 0.15)' : DesignTokens.colors.badge.warningBgLight,
          border: theme.isDark ? 'rgba(245, 158, 11, 0.3)' : DesignTokens.colors.badge.warningBorderLight,
          text: theme.accentWarning,
        };
      case 'danger':
        return {
          bg: theme.isDark ? 'rgba(239, 68, 68, 0.15)' : DesignTokens.colors.badge.dangerBgLight,
          border: theme.isDark ? 'rgba(239, 68, 68, 0.3)' : DesignTokens.colors.badge.dangerBorderLight,
          text: theme.accentDanger,
        };
      case 'info':
        return {
          bg: theme.isDark ? 'rgba(129, 140, 248, 0.15)' : DesignTokens.colors.badge.infoBgLight,
          border: theme.isDark ? 'rgba(129, 140, 248, 0.3)' : DesignTokens.colors.badge.infoBorderLight,
          text: theme.accentPrimary,
        };
      case 'neutral':
      default:
        return {
          bg: theme.chipBg,
          border: theme.chipBorder,
          text: theme.textSecondary,
        };
    }
  };

  const colors = getColors();

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: colors.bg,
          borderColor: colors.border,
        },
        style,
      ]}
    >
      {dot && <View style={[styles.dot, { backgroundColor: colors.text }]} />}
      <Text style={[Typography.statusBadge, { color: colors.text }, textStyle]}>
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    gap: 4,
    alignSelf: 'flex-start',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
