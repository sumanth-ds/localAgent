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
          backgroundColor: theme.isDark ? 'rgba(16, 185, 129, 0.12)' : 'rgba(5, 150, 105, 0.10)',
          borderColor: theme.isDark ? 'rgba(16, 185, 129, 0.25)' : 'rgba(5, 150, 105, 0.20)',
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
    paddingHorizontal: DesignTokens.spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
  },
  dotContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  pillText: {
    ...Typography.smallMeta,
    fontWeight: '600',
  },
  dotLabel: {
    ...Typography.smallMeta,
  },
});
