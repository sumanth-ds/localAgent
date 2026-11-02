import React from 'react';
import { View, StatusBar, Platform, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../../../constants/DesignTokens';
import { Typography as DesignTypography } from '../../../constants/DesignTokens';
import { Typography } from '../../../constants/Typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '../../components/AppIcon';

interface SettingsHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  actionBadge?: string;
}

export const SettingsHeader: React.FC<SettingsHeaderProps> = ({
  title,
  onBack,
  actionBadge,
}) => {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.header,
        {
          paddingTop: Platform.OS === 'android' ? 10 : 8,
          backgroundColor: theme.surface,
          borderBottomColor: theme.border,
        },
      ]}
    >
      {onBack ? (
        <TouchableOpacity
          style={[styles.backButton, { backgroundColor: theme.surfaceElevated }]}
          onPress={onBack}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <AppIcon name="back" size={22} color={theme.textPrimary} strokeWidth={2.4} />
        </TouchableOpacity>
      ) : null}

      <View style={styles.titleContainer}>
        <View style={styles.titleRow}>
          <Text style={[DesignTypography.screenTitle, { color: theme.textPrimary }]} numberOfLines={1}>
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
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
