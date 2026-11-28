import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../../shared/theme';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';

export interface ChatTopNavBarProps {
  onOpenHistory: () => void;
  onNewChat: () => void;
  topInset?: number;
}

export const ChatTopNavBar: React.FC<ChatTopNavBarProps> = ({
  onOpenHistory,
  onNewChat,
  topInset = 8,
}) => {
  const theme = useTheme();

  return (
    <View style={[styles.topHeaderBar, { top: topInset }]}>
      {/* Independently centered brand identity */}
      <View style={styles.centerTitleOverlay} pointerEvents="none">
        <View
          style={[
            styles.brandRow,
            {
              backgroundColor: theme.glassBg,
              borderColor: theme.glassBorder,
              shadowColor: theme.shadowColor,
            },
          ]}
        >
          <AppIcon name="sparkles" size={16} color={theme.accentPrimary} strokeWidth={2.1} />
          <Text
            style={[styles.topBarTitle, { color: theme.textPrimary }]}
            numberOfLines={1}
            accessibilityRole="header"
          >
            Kyvanta
          </Text>
        </View>
      </View>

      {/* Left Action: Chat History Drawer */}
      <TouchableOpacity
        onPress={onOpenHistory}
        style={[
          styles.topBarIconButton,
          {
            backgroundColor: theme.glassBg,
            borderColor: theme.glassBorder,
            shadowColor: theme.shadowColor,
          },
        ]}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Open chat history"
        accessibilityHint="View previous conversations, voice mode, and settings"
      >
        <AppIcon name="history" size={20} color={theme.textPrimary} strokeWidth={1.9} />
      </TouchableOpacity>

      {/* Right Action: Start New Chat */}
      <TouchableOpacity
        onPress={onNewChat}
        style={[
          styles.topBarIconButton,
          {
            backgroundColor: theme.glassBg,
            borderColor: theme.glassBorder,
            shadowColor: theme.shadowColor,
          },
        ]}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Start a new chat"
        accessibilityHint="Create a new private conversation"
      >
        <AppIcon name="edit-3" size={19} color={theme.textPrimary} strokeWidth={1.9} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  topHeaderBar: {
    position: 'absolute',
    left: DesignTokens.spacing.md + 4,
    right: DesignTokens.spacing.md + 4,
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'transparent',
    zIndex: 10,
  },
  centerTitleOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.xs + 2,
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: DesignTokens.spacing.xs + 3,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  topBarIconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  topBarTitle: {
    ...Typography.navLabel,
    fontSize: 16,
    fontWeight: '600',
  },
});
