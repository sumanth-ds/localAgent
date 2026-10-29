import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../constants/DesignTokens';
import { Typography } from '../../constants/Typography';
import { AppIcon, type IconName } from './AppIcon';

export type MainTabType = 'chat' | 'voice' | 'history' | 'settings';

interface ModernBottomNavProps {
  activeTab: MainTabType;
  onTabChange: (tab: MainTabType) => void;
  visible?: boolean;
}

export const ModernBottomNav: React.FC<ModernBottomNavProps> = ({
  activeTab,
  onTabChange,
  visible = true,
}) => {
  const insets = useSafeAreaInsets();
  const theme = useTheme();

  if (!visible) return null;

  const bottomPadding = Math.max(insets.bottom, 10);

  const tabs: { key: MainTabType; label: string; icon: IconName }[] = [
    { key: 'chat', label: 'Chat', icon: 'chat' },
    { key: 'voice', label: 'Voice', icon: 'mic' },
    { key: 'history', label: 'History', icon: 'history' },
    { key: 'settings', label: 'Settings', icon: 'settings' },
  ];

  return (
    <View style={[styles.outerWrapper, { paddingBottom: bottomPadding }]}>
      <View
        style={[
          styles.pillContainer,
          {
            backgroundColor: theme.navBg,
            borderColor: theme.navBorder,
            shadowColor: theme.shadowColor,
          },
        ]}
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          const iconColor = isActive ? theme.activeTabText : theme.textMuted;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[
                styles.tabItem,
                isActive && {
                  backgroundColor: theme.activeTabBg,
                  borderRadius: 24,
                },
              ]}
              onPress={() => onTabChange(tab.key)}
              activeOpacity={0.7}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={`${tab.label} tab`}
            >
              <View style={styles.tabContent}>
                <AppIcon name={tab.icon} size={18} color={iconColor} strokeWidth={isActive ? 2.4 : 1.8} />
                <Text
                  style={[
                    isActive ? Typography.navLabelActive : Typography.navLabel,
                    { color: iconColor },
                  ]}
                >
                  {tab.label}
                </Text>
              </View>
              {isActive && (
                <View
                  style={[
                    styles.activeIndicator,
                    { backgroundColor: theme.accentPrimary },
                  ]}
                />
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  outerWrapper: {
    paddingHorizontal: 20,
    paddingTop: 8,
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    pointerEvents: 'box-none',
    zIndex: 999,
  },
  pillContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 420,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    paddingHorizontal: 6,
    paddingVertical: 5,
    ...Platform.select({
      android: {
        elevation: 12,
      },
      ios: {
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.2,
        shadowRadius: 12,
      },
    }),
  },
  tabItem: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginHorizontal: 3,
  },
  tabContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
  },
  activeIndicator: {
    position: 'absolute',
    bottom: 2,
    width: 16,
    height: 3,
    borderRadius: 1.5,
  },
});
