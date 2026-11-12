import React from 'react';
import { View, Text, StyleSheet, type ViewStyle } from 'react-native';
import { useTheme, DesignTokens, SettingsTypography } from '../../../../constants/DesignTokens';

interface SettingsProgressBarProps {
  progress: number; // 0..100
  label?: string;
  style?: ViewStyle;
}

/**
 * Standardized progress indicator bar for downloads and storage usage.
 */
export const SettingsProgressBar: React.FC<SettingsProgressBarProps> = ({
  progress,
  label,
  style,
}) => {
  const theme = useTheme();
  const clamped = Math.max(0, Math.min(100, progress));

  return (
    <View style={[styles.container, style]}>
      <View style={[styles.track, { backgroundColor: theme.surfaceElevated }]}>
        <View
          style={[
            styles.fill,
            {
              width: `${clamped}%`,
              backgroundColor: theme.accentPrimary,
            },
          ]}
        />
      </View>
      {label ? (
        <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  track: {
    height: 6,
    borderRadius: DesignTokens.borderRadius.full,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: DesignTokens.borderRadius.full,
  },
  label: {
    ...SettingsTypography.rowSubtitle,
  },
});
