import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../constants/DesignTokens';

export type MainTabType = 'voice' | 'chat' | 'settings';

interface ModernBottomNavProps {
  activeTab: MainTabType;
  onTabChange: (tab: MainTabType) => void;
}

export const ModernBottomNav: React.FC<ModernBottomNavProps> = ({ activeTab, onTabChange }) => {
  const insets = useSafeAreaInsets();
  const theme = useTheme();

  // Ensure floating pill avoids system navigation bar/gesture bar
  const bottomPadding = Math.max(insets.bottom, 10);

  const tabs: { key: MainTabType; label: string; icon: string; badge?: string }[] = [
    { key: 'voice', label: 'Voice', icon: '🎙️' },
    { key: 'chat', label: 'Chat', icon: '💬' },
    { key: 'settings', label: 'Settings', icon: '⚙️' },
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
                <Text style={[styles.icon, isActive && styles.iconActive]}>{tab.icon}</Text>
                <Text
                  style={[
                    styles.label,
                    { color: isActive ? theme.activeTabText : theme.textMuted },
                    isActive && styles.labelActive,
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
  },
  pillContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 420,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    paddingHorizontal: 8,
    paddingVertical: 6,
    ...Platform.select({
      android: {
        elevation: 10,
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
    gap: 6,
    paddingHorizontal: 12,
  },
  icon: {
    fontSize: 18,
  },
  iconActive: {
    transform: [{ scale: 1.1 }],
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  labelActive: {
    fontWeight: '800',
  },
  activeIndicator: {
    position: 'absolute',
    bottom: 3,
    width: 14,
    height: 3,
    borderRadius: 1.5,
  },
});
