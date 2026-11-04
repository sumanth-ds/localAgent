import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';

interface PrivacyBadgeProps {
  label?: string;
  variant?: 'subtle' | 'pill' | 'dot';
}

export const PrivacyBadge: React.FC<PrivacyBadgeProps> = ({
  label = 'On-device',
  variant = 'pill',
}) => {
  const theme = useTheme();

  if (variant === 'dot') {
    return (
      <View style={styles.dotContainer}>
        <View style={[styles.dot, { backgroundColor: theme.accentSecondary }]} />
        <Text style={[styles.dotLabel, { color: theme.textSecondary }]}>{label}</Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.pillContainer,
        {
          backgroundColor: theme.isDark ? 'rgba(16, 185, 129, 0.10)' : 'rgba(5, 150, 105, 0.08)',
          borderColor: theme.isDark ? 'rgba(16, 185, 129, 0.22)' : 'rgba(5, 150, 105, 0.18)',
        },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: theme.accentSecondary }]} />
      <Text style={[styles.pillText, { color: theme.accentSecondary }]}>{label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  pillContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: DesignTokens.spacing.sm,
    paddingVertical: 3,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
  },
  dotContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginRight: 5,
  },
  pillText: {
    ...Typography.caption,
    fontSize: 10,
    fontWeight: '600',
  },
  dotLabel: {
    ...Typography.caption,
    fontSize: 10,
  },
});
