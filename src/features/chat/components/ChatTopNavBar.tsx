import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../../shared/theme';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';

export interface ChatTopNavBarProps {
  onOpenHistory: () => void;
  onOpenSettings: () => void;
  onSwitchToVoice: () => void;
  topInset?: number;
}

export const ChatTopNavBar: React.FC<ChatTopNavBarProps> = ({
  onOpenHistory,
  onOpenSettings,
  onSwitchToVoice,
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

      {/* Center Action: Tab Pill Switcher (Chat / Voice) */}
      <View style={[styles.topBarPill, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <TouchableOpacity
          style={[styles.topBarPillTab, styles.topBarPillTabActive, { backgroundColor: theme.surfaceElevated }]}
          activeOpacity={0.9}
          accessibilityRole="tab"
          accessibilityLabel="Chat tab"
          accessibilityState={{ selected: true }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={[styles.topBarPillText, { color: theme.textPrimary }]}>Chat</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.topBarPillTab}
          onPress={onSwitchToVoice}
          activeOpacity={0.7}
          accessibilityRole="tab"
          accessibilityLabel="Switch to Voice tab"
          accessibilityState={{ selected: false }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={[styles.topBarPillText, { color: theme.textSecondary }]}>Voice</Text>
        </TouchableOpacity>
      </View>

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
  topBarPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1,
    padding: 3,
    elevation: 1,
  },
  topBarPillTab: {
    paddingHorizontal: 20,
    paddingVertical: 7,
    borderRadius: 18,
  },
  topBarPillTabActive: {
    shadowColor: DesignTokens.colors.backgroundDark,
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  topBarPillText: {
    ...Typography.navLabel,
    fontWeight: '600',
  },
});
