import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';
import { PrivacyBadge } from './PrivacyBadge';
import { AppIcon } from './AppIcon';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  showPrivacyBadge?: boolean;
  showLogo?: boolean;
  onBack?: () => void;
  rightAction?: {
    icon: React.ReactNode;
    onPress: () => void;
    label?: string;
  };
}

export const ScreenHeader: React.FC<ScreenHeaderProps> = ({
  title,
  subtitle,
  showPrivacyBadge = true,
  onBack,
  rightAction,
}) => {
  const theme = useTheme();

  if (title === 'Voice') return null;

  return (
    <View style={[styles.header, { borderBottomColor: theme.border }]}>
      <View style={styles.titleColumn}>
        <View style={styles.titleRow}>
          {onBack && !rightAction && (
            <TouchableOpacity
              onPress={onBack}
              style={[styles.backBtn, { backgroundColor: theme.surfaceElevated }]}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <AppIcon name="back" size={20} color={theme.textPrimary} strokeWidth={2.4} />
            </TouchableOpacity>
          )}
          <Text style={[styles.title, { color: theme.textPrimary }]}>{title}</Text>
          {showPrivacyBadge && (
            <View style={styles.badgeWrapper}>
              <PrivacyBadge label="On-device" />
            </View>
          )}
        </View>
        {subtitle && (
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{subtitle}</Text>
        )}
      </View>

      {rightAction && (
        <TouchableOpacity
          onPress={rightAction.onPress}
          style={[styles.actionBtn, { backgroundColor: theme.surfaceElevated }]}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          {rightAction.icon}
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: DesignTokens.spacing.xl,
    paddingTop: DesignTokens.spacing.md,
    paddingBottom: DesignTokens.spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    backgroundColor: 'transparent',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  titleColumn: {
    flex: 1,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  title: {
    ...Typography.screenTitle,
  },
  badgeWrapper: {
    marginLeft: DesignTokens.spacing.sm,
  },
  subtitle: {
    ...Typography.secondary,
    marginTop: 2,
  },
  actionBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: DesignTokens.spacing.sm,
  },
});
