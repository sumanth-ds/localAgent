import React, { useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Pressable, Modal, StyleSheet } from 'react-native';
import { useTheme, DesignTokens, Typography } from '../../../shared/theme';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';
import { triggerHaptic } from '../../../shared/utils/haptics';

export interface ChatTopNavBarProps {
  onOpenHistory: () => void;
  onNewChat: () => void;
  onOpenHub?: () => void;
  onOpenVoice?: () => void;
  onOpenSettings?: () => void;
  topInset?: number;
}

export const ChatTopNavBar: React.FC<ChatTopNavBarProps> = ({
  onOpenHistory,
  onNewChat,
  onOpenHub,
  onOpenVoice,
  onOpenSettings,
  topInset = 8,
}) => {
  const theme = useTheme();
  const [menuVisible, setMenuVisible] = useState(false);
  const [menuTop, setMenuTop] = useState(topInset + 64);
  const brandButtonRef = useRef<React.ComponentRef<typeof View>>(null);

  const hasQuickNav = Boolean(onOpenHub || onOpenVoice || onOpenSettings);

  const openMenu = () => {
    if (!hasQuickNav) return;
    triggerHaptic('selection');
    if (menuVisible) {
      setMenuVisible(false);
      return;
    }
    if (brandButtonRef.current?.measureInWindow) {
      brandButtonRef.current.measureInWindow((_x, y, _width, height) => {
        if (height > 0) {
          setMenuTop(y + height + DesignTokens.spacing.xs);
        }
        setMenuVisible(true);
      });
    } else {
      setMenuTop(topInset + 64);
      setMenuVisible(true);
    }
  };

  const handleNavigate = (callback?: () => void) => {
    triggerHaptic('selection');
    setMenuVisible(false);
    callback?.();
  };

  return (
    <View style={[styles.topHeaderBar, { paddingTop: topInset }]}>
      {/* Independently centered brand identity */}
      <View
        style={[
          styles.centerTitleOverlay,
          { paddingTop: topInset, paddingBottom: DesignTokens.spacing.xs },
        ]}
        pointerEvents="box-none"
      >
        <View ref={brandButtonRef} collapsable={false}>
          <TouchableOpacity
            onPress={openMenu}
            disabled={!hasQuickNav}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Kyvanta quick navigation"
            accessibilityHint="Opens quick shortcuts to Voice Assistant and Settings"
            hitSlop={{ top: 6, bottom: 6, left: 10, right: 10 }}
            style={[
              styles.brandRow,
              {
                backgroundColor: theme.inputBg,
                borderColor: menuVisible ? theme.accentPrimary : theme.border,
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
          </TouchableOpacity>
        </View>
      </View>

      {/* Quick Navigation Glass Tooltip */}
      <Modal
        visible={menuVisible}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setMenuVisible(false)}
      >
        <Pressable
          style={styles.tooltipBackdrop}
          onPress={() => setMenuVisible(false)}
          accessibilityRole="button"
          accessibilityLabel="Dismiss quick navigation menu"
        >
          <View
            style={[
              styles.tooltipCard,
              {
                top: menuTop,
                backgroundColor: theme.glassBgElevated,
                borderColor: theme.glassBorder,
                shadowColor: theme.shadowColor,
              },
            ]}
          >
            {onOpenHub && (
              <>
                <TouchableOpacity
                  style={styles.tooltipItem}
                  onPress={() => handleNavigate(onOpenHub)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Go to AI Hub"
                >
                  <View style={[styles.tooltipIconWrap, { backgroundColor: theme.accentSoft }]}>
                    <AppIcon name="apps" size={17} color={theme.accentPrimary} strokeWidth={2} />
                  </View>
                  <Text style={[styles.tooltipLabel, { color: theme.textPrimary }]}>
                    AI Hub
                  </Text>
                </TouchableOpacity>
                {(onOpenVoice || onOpenSettings) && (
                  <View style={[styles.tooltipDivider, { backgroundColor: theme.glassBorder }]} />
                )}
              </>
            )}

            {onOpenVoice && (
              <TouchableOpacity
                style={styles.tooltipItem}
                onPress={() => handleNavigate(onOpenVoice)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Go to Voice Assistant"
              >
                <View style={[styles.tooltipIconWrap, { backgroundColor: theme.accentSoft }]}>
                  <AppIcon name="mic" size={17} color={theme.accentPrimary} strokeWidth={2} />
                </View>
                <Text style={[styles.tooltipLabel, { color: theme.textPrimary }]}>
                  Voice
                </Text>
              </TouchableOpacity>
            )}

            {onOpenVoice && onOpenSettings && (
              <View style={[styles.tooltipDivider, { backgroundColor: theme.glassBorder }]} />
            )}

            {onOpenSettings && (
              <TouchableOpacity
                style={styles.tooltipItem}
                onPress={() => handleNavigate(onOpenSettings)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Go to Settings"
              >
                <View style={[styles.tooltipIconWrap, { backgroundColor: theme.glassBgSecondary }]}>
                  <AppIcon name="settings" size={17} color={theme.textPrimary} strokeWidth={2} />
                </View>
                <Text style={[styles.tooltipLabel, { color: theme.textPrimary }]}>
                  Settings
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </Pressable>
      </Modal>

      {/* Left Action: Chat History Drawer */}
      <TouchableOpacity
        onPress={() => {
          triggerHaptic('light');
          onOpenHistory();
        }}
        style={[
          styles.topBarIconButton,
          {
            backgroundColor: theme.inputBg,
            borderColor: theme.border,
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
        onPress={() => {
          triggerHaptic('light');
          onNewChat();
        }}
        style={[
          styles.topBarIconButton,
          {
            backgroundColor: theme.inputBg,
            borderColor: theme.border,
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
    paddingHorizontal: DesignTokens.spacing.md + 4,
    paddingBottom: DesignTokens.spacing.xs,
    minHeight: 56,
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
  tooltipBackdrop: {
    flex: 1,
    alignItems: 'center',
  },
  tooltipCard: {
    position: 'absolute',
    minWidth: 176,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 6,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 8,
  },
  tooltipItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DesignTokens.spacing.sm + 2,
    minHeight: 48,
    paddingHorizontal: DesignTokens.spacing.sm + 2,
    borderRadius: 12,
  },
  tooltipIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tooltipLabel: {
    ...Typography.bodyMedium,
    fontWeight: '600',
  },
  tooltipDivider: {
    height: 1,
    marginHorizontal: DesignTokens.spacing.sm,
    marginVertical: 2,
  },
});
