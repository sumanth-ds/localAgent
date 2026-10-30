import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../../../constants/DesignTokens';
import { Typography } from '../../../constants/Typography';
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
    <View
      style={[
        styles.header,
        {
          backgroundColor: theme.surface,
          borderBottomColor: theme.border,
        },
      ]}
    >
      {onBack ? <TouchableOpacity
        style={[styles.backButton, { backgroundColor: theme.surfaceElevated }]}
        onPress={onBack}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      >
        <AppIcon name="back" size={22} color={theme.textPrimary} strokeWidth={2.4} />
      </TouchableOpacity> : <View style={styles.backButtonPlaceholder} />}

      <View style={styles.titleContainer}>
        <View style={styles.titleRow}>
          <Text style={[Typography.cardTitle, { color: theme.textPrimary }]} numberOfLines={1}>
            {title}
          </Text>
          {actionBadge && (
            <View style={[styles.badge, { backgroundColor: theme.activeTabBg }]}>
              <Text style={[Typography.statusBadge, { color: theme.accentPrimary }]}>
                {actionBadge}
              </Text>
            </View>
          )}
        </View>
        {subtitle && (
          <Text style={[Typography.caption, { color: theme.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 72,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonPlaceholder: { width: 44, height: 44 },
  titleContainer: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
});
