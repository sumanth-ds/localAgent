import React from 'react';
import { View, Platform, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme, DesignTokens, SettingsTypography } from '../../../shared/theme';
import { triggerHaptic } from '../../../shared/utils/haptics';
import { AppIcon } from '../../components/AppIcon';

interface SettingsHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  actionBadge?: string;
}

export const SettingsHeader: React.FC<SettingsHeaderProps> = ({
  title,
  subtitle,
  onBack,
  actionBadge,
}) => {
  const theme = useTheme();

  return (
    <View style={styles.header}>
      <View style={styles.topRow}>
        <View style={styles.leftGroup}>
          {onBack ? (
            <TouchableOpacity
              style={[
                styles.backButton,
                {
                  backgroundColor: theme.glassBg,
                  borderColor: theme.border,
                },
              ]}
              onPress={() => {
                triggerHaptic('light');
                onBack();
              }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <AppIcon name="back" size={20} color={theme.textPrimary} strokeWidth={2.1} />
            </TouchableOpacity>
          ) : null}

          <Text
            style={[styles.title, { color: theme.textPrimary }]}
            numberOfLines={1}
          >
            {title}
          </Text>

          {actionBadge && (
            <View style={[styles.badge, { backgroundColor: theme.accentSoft, borderColor: theme.glassBorder, borderWidth: 1 }]}>
              <Text style={[styles.badgeText, { color: theme.accentPrimary }]}>
                {actionBadge}
              </Text>
            </View>
          )}
        </View>
      </View>

      {subtitle ? (
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: Platform.OS === 'android' ? DesignTokens.spacing.sm : DesignTokens.spacing.sm + 2,
    paddingBottom: DesignTokens.spacing.sm,
    minHeight: 52,
    justifyContent: 'center',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  leftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.md,
    flex: 1,
  },
  backButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -DesignTokens.spacing.xs,
  },
  title: {
    ...SettingsTypography.screenTitle,
  },
  subtitle: {
    ...SettingsTypography.screenSubtitle,
    marginTop: 4,
    paddingLeft: 48,
  },
  badge: {
    paddingHorizontal: DesignTokens.spacing.sm,
    paddingVertical: 3,
    borderRadius: DesignTokens.borderRadius.sm,
  },
  badgeText: {
    ...SettingsTypography.badgeText,
  },
});
