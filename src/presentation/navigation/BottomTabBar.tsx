import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useTheme, DesignTokens, Typography } from '../../shared/theme';
import { AppIcon, type IconName } from '../../shared/ui/Icon/AppIcon';
import { triggerHaptic } from '../../shared/utils/haptics';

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

const TAB_SPRING = { damping: 22, stiffness: 280, mass: 0.85 };

interface TabButtonProps {
  item: TabItemConfig;
  isActive: boolean;
  onPress: () => void;
  activeColor: string;
  inactiveColor: string;
}

const TabButton: React.FC<TabButtonProps> = ({
  item,
  isActive,
  onPress,
  activeColor,
  inactiveColor,
}) => {
  const pressScale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  return (
    <Pressable
      style={styles.tabPressable}
      onPressIn={() => {
        pressScale.value = withSpring(0.95, { damping: 18, stiffness: 360 });
      }}
      onPressOut={() => {
        pressScale.value = withSpring(1, { damping: 18, stiffness: 320 });
      }}
      onPress={() => {
        triggerHaptic('selection');
        onPress();
      }}
      accessibilityRole="tab"
      accessibilityLabel={item.accessibilityLabel}
      accessibilityState={{ selected: isActive }}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
      <Animated.View style={[styles.tabButton, animatedStyle]}>
        <AppIcon
          name={item.icon}
          size={18}
          color={isActive ? activeColor : inactiveColor}
        />
        <Text
          style={[
            styles.tabLabel,
            { color: isActive ? activeColor : inactiveColor },
          ]}
          numberOfLines={1}
        >
          {item.label}
        </Text>
      </Animated.View>
    </Pressable>
  );
};

export const BottomTabBar: React.FC<BottomTabBarProps> = ({ activeTab, onTabChange }) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPadding = insets.bottom > 0 ? insets.bottom : DesignTokens.spacing.sm;
  const [trackWidth, setTrackWidth] = useState(0);

  const activeIndex = Math.max(0, TAB_ITEMS.findIndex((item) => item.key === activeTab));
  const pillTranslateX = useSharedValue(0);

  const innerTrackWidth = Math.max(0, trackWidth - DesignTokens.spacing.xs * 2);
  const pillWidth = innerTrackWidth > 0 ? innerTrackWidth / TAB_ITEMS.length : 0;

  useEffect(() => {
    if (pillWidth > 0) {
      pillTranslateX.value = withSpring(activeIndex * pillWidth, TAB_SPRING);
    }
  }, [activeIndex, pillTranslateX, pillWidth]);

  const activePillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillTranslateX.value }],
  }));

  const handleTrackLayout = (event: LayoutChangeEvent) => {
    const measuredWidth = event.nativeEvent.layout.width;
    if (measuredWidth > 0 && measuredWidth !== trackWidth) {
      setTrackWidth(measuredWidth);
      const nextPillWidth = Math.max(0, measuredWidth - DesignTokens.spacing.xs * 2) / TAB_ITEMS.length;
      pillTranslateX.value = activeIndex * nextPillWidth;
    }
  };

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
        onLayout={handleTrackLayout}
        style={[
          styles.pillTrack,
          {
            backgroundColor: theme.glassBgElevated,
            borderColor: theme.glassBorder,
            shadowColor: theme.shadowColor,
          },
        ]}
      >
        {pillWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activePillIndicator,
              {
                width: pillWidth,
                backgroundColor: theme.activeTabBg,
              },
              activePillStyle,
            ]}
          />
        )}
        {TAB_ITEMS.map((item) => (
          <TabButton
            key={item.key}
            item={item}
            isActive={activeTab === item.key}
            onPress={() => onTabChange(item.key)}
            activeColor={theme.activeTabText}
            inactiveColor={theme.textSecondary}
          />
        ))}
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
    position: 'relative',
  },
  activePillIndicator: {
    position: 'absolute',
    left: DesignTokens.spacing.xs,
    top: DesignTokens.spacing.xs,
    bottom: DesignTokens.spacing.xs,
    borderRadius: DesignTokens.borderRadius.full,
  },
  tabPressable: {
    flex: 1,
  },
  tabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: DesignTokens.spacing.xs + 2,
    minHeight: 48,
    borderRadius: DesignTokens.borderRadius.full,
    paddingHorizontal: DesignTokens.spacing.sm,
  },
  tabLabel: {
    ...Typography.navLabel,
    fontWeight: '600',
  },
});
