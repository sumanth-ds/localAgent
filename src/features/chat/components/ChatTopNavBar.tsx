import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme, DesignTokens } from '../../../shared/theme';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';
import { GlassSurface } from '../../../shared/ui/Glass/GlassSurface';
import { triggerHaptic } from '../../../shared/utils/haptics';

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
    <View style={[styles.topHeaderBar, { paddingTop: topInset }]}>
      {/* Left Action: Chat History Drawer */}
      <GlassSurface variant="secondary" useNativeBlur blurIntensity={22} style={styles.topBarGlassButton}>
        <TouchableOpacity
          onPress={() => {
            triggerHaptic('light');
            onOpenHistory();
          }}
          style={styles.topBarIconButton}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Open chat history"
          accessibilityHint="View previous conversations, voice mode, and settings"
        >
          <AppIcon name="history" size={20} color={theme.textPrimary} strokeWidth={1.9} />
        </TouchableOpacity>
      </GlassSurface>

      {/* Right Action: Start New Chat */}
      <GlassSurface variant="secondary" useNativeBlur blurIntensity={22} style={styles.topBarGlassButton}>
        <TouchableOpacity
          onPress={() => {
            triggerHaptic('light');
            onNewChat();
          }}
          style={styles.topBarIconButton}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Start a new chat"
          accessibilityHint="Create a new private conversation"
        >
          <AppIcon name="edit-3" size={19} color={theme.textPrimary} strokeWidth={1.9} />
        </TouchableOpacity>
      </GlassSurface>
    </View>
  );
};

const styles = StyleSheet.create({
  topHeaderBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: DesignTokens.spacing.md + 4,
    paddingBottom: DesignTokens.spacing.xs,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'transparent',
    zIndex: 20,
  },
  topBarGlassButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarIconButton: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
