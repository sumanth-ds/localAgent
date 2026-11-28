import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, DesignTokens, Typography } from '../../shared/theme';
import { AppIcon, type IconName } from '../../shared/ui/Icon/AppIcon';

export type BottomTabKey = 'chat' | 'voice' | 'settings';

export interface BottomTabBarProps {
  activeTab: BottomTabKey;
  onTabChange: (tab: BottomTabKey) => void;
}

interface TabItemConfig {
  key: BottomTabKey;
  label: string;
  icon: IconName;
  accessibilityLabel: string;
}

const TAB_ITEMS: readonly TabItemConfig[] = [
  { key: 'chat', label: 'Chat', icon: 'chat', accessibilityLabel: 'Chat tab' },
  { key: 'voice', label: 'Voice', icon: 'mic', accessibilityLabel: 'Voice tab' },
  { key: 'settings', label: 'Settings', icon: 'settings', accessibilityLabel: 'Settings tab' },
];

export const BottomTabBar: React.FC<BottomTabBarProps> = ({ activeTab, onTabChange }) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPadding = insets.bottom > 0 ? insets.bottom : DesignTokens.spacing.sm;

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: 'transparent',
          paddingBottom: bottomPadding,
        },
      ]}
    >
      <View
        style={[
          styles.pillTrack,
          {
            backgroundColor: theme.glassBgElevated,
            borderColor: theme.glassBorder,
            shadowColor: theme.shadowColor,
          },
        ]}
      >
        {TAB_ITEMS.map((item) => {
          const isActive = activeTab === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              style={[
                styles.tabButton,
                isActive && [
                  styles.tabButtonActive,
                  { backgroundColor: theme.activeTabBg },
                ],
              ]}
              onPress={() => onTabChange(item.key)}
              activeOpacity={0.78}
              accessibilityRole="tab"
              accessibilityLabel={item.accessibilityLabel}
              accessibilityState={{ selected: isActive }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <AppIcon
                name={item.icon}
                size={18}
                color={isActive ? theme.activeTabText : theme.textSecondary}
              />
              <Text
                style={[
                  styles.tabLabel,
                  { color: isActive ? theme.activeTabText : theme.textSecondary },
                ]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
    padding: DesignTokens.spacing.xs,
    width: '100%',
    maxWidth: 420,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: DesignTokens.spacing.xs + 2,
    minHeight: 48,
    borderRadius: DesignTokens.borderRadius.full,
    paddingHorizontal: DesignTokens.spacing.sm,
  },
  tabButtonActive: {
    elevation: 1,
  },
  tabLabel: {
    ...Typography.navLabel,
    fontWeight: '600',
  },
});
