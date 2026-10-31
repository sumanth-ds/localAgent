import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';
import { PrivacyBadge } from './PrivacyBadge';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  showPrivacyBadge?: boolean;
  showLogo?: boolean;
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
  showLogo = true,
  rightAction,
}) => {
  const theme = useTheme();

  if (title === 'Voice') return null;

  return (
    <View style={[styles.header, { borderBottomColor: theme.border }]}>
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
  titleColumn: {
    flex: 1,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logo: {
    width: 24,
    height: 24,
    borderRadius: 6,
    marginRight: 8,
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
