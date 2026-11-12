import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme, DesignTokens, SettingsTypography } from '../../../../constants/DesignTokens';
import { AppIcon, type IconName } from '../../../components/AppIcon';

interface SettingsEmptyStateProps {
  icon: IconName;
  title: string;
  subtitle?: string;
}

/**
 * Standardized empty state view for settings lists and history pages.
 */
export const SettingsEmptyState: React.FC<SettingsEmptyStateProps> = ({
  icon,
  title,
  subtitle,
}) => {
  const theme = useTheme();

  return (
    <View style={styles.container}>
      <View style={[styles.iconCircle, { backgroundColor: theme.surfaceElevated }]}>
        <AppIcon name={icon} size={32} color={theme.textMuted} strokeWidth={1.8} />
      </View>
      <Text style={[styles.title, { color: theme.textSecondary }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>{subtitle}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: DesignTokens.spacing.xxl,
    paddingHorizontal: DesignTokens.spacing.lg,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: DesignTokens.spacing.md,
  },
  title: {
    ...SettingsTypography.rowTitle,
    textAlign: 'center',
  },
  subtitle: {
    ...SettingsTypography.rowSubtitle,
    textAlign: 'center',
    marginTop: 6,
  },
});
