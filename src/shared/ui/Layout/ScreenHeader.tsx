import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../theme';
import { triggerHaptic } from '../../utils/haptics';
import { PrivacyBadge } from '../../../presentation/components/PrivacyBadge';
import { AppIcon } from '../Icon/AppIcon';

export interface ScreenHeaderProps {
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
    <View style={styles.header}>
      <View style={styles.leftGroup}>
        {onBack && (
          <TouchableOpacity
            onPress={() => {
              triggerHaptic('light');
              onBack();
            }}
            style={styles.backBtn}
            activeOpacity={0.7}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <AppIcon name="back" size={22} color={theme.textPrimary} strokeWidth={2.2} />
          </TouchableOpacity>
        )}
        <View style={styles.titleColumn}>
          <View style={styles.titleRow}>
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
      </View>

      {rightAction && (
        <TouchableOpacity
          onPress={() => {
            triggerHaptic('light');
            rightAction.onPress();
          }}
          style={styles.actionBtn}
          activeOpacity={0.7}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel={rightAction.label || 'Header action'}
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
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: Platform.OS === 'android' ? DesignTokens.spacing.sm : DesignTokens.spacing.sm + 2,
    paddingBottom: DesignTokens.spacing.sm,
    minHeight: 52,
    backgroundColor: 'transparent',
  },
  leftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: DesignTokens.spacing.sm,
    marginLeft: -DesignTokens.spacing.sm,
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
    ...Typography.title,
  },
  badgeWrapper: {
    marginLeft: DesignTokens.spacing.sm,
  },
  subtitle: {
    ...Typography.secondary,
    marginTop: 2,
  },
  actionBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
