import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../../shared/theme';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';

export interface ChatTopNavBarProps {
  onOpenHistory: () => void;
  onOpenSettings: () => void;
  onSwitchToVoice?: () => void;
  topInset?: number;
}

export const ChatTopNavBar: React.FC<ChatTopNavBarProps> = ({
  onOpenHistory,
  onOpenSettings,
  topInset = 16,
}) => {
  const theme = useTheme();

  return (
    <View style={[styles.topHeaderBar, { top: topInset }]}>
      {/* Left Action: Chat History Drawer */}
      <TouchableOpacity
        onPress={onOpenHistory}
        style={styles.topBarIconButton}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Open chat history drawer"
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <AppIcon name="history" size={20} color={theme.textPrimary} />
      </TouchableOpacity>

      {/* Center Spacer (page ribbons moved to BottomTabBar) */}
      <Text style={[styles.topBarTitle, { color: theme.textPrimary }]} numberOfLines={1}>
        Kyvanta
      </Text>

      {/* Right Action: Settings Navigation */}
      <TouchableOpacity
        onPress={onOpenSettings}
        style={styles.topBarIconButton}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Open settings"
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <AppIcon name="settings" size={20} color={theme.textPrimary} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  topHeaderBar: {
    position: 'absolute',
    left: DesignTokens.spacing.md,
    right: DesignTokens.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'transparent',
    zIndex: 10,
  },
  topBarIconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    ...Typography.navLabel,
    fontWeight: '600',
  },
});
