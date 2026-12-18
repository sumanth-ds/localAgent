import React from 'react';
import { View, StyleSheet, ViewStyle, Pressable } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useTheme, borderRadius, spacing } from '../../theme';
import { triggerHaptic } from '../../utils/haptics';
import { useReduceMotion } from '../hooks/useReduceMotion';

export interface CardProps {
  children: React.ReactNode;
  variant?: 'surface' | 'elevated' | 'outlined' | 'glass';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  style?: ViewStyle;
  onPress?: () => void;
  activeOpacity?: number;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'none';
}

const CARD_SPRING_IN = { damping: 18, stiffness: 360 };
const CARD_SPRING_OUT = { damping: 18, stiffness: 320 };

export const Card: React.FC<CardProps> = ({
  children,
  variant = 'surface',
  padding = 'md',
  style,
  onPress,
  activeOpacity = 0.88,
  accessibilityLabel,
  accessibilityRole = 'button',
}) => {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  const pressScale = useSharedValue(1);
  const pressOpacity = useSharedValue(1);

  const animatedPressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
    opacity: pressOpacity.value,
  }));

  const getBackgroundColor = () => {
    switch (variant) {
      case 'glass':
        return theme.glassTint;
      case 'elevated':
        return theme.glassTintElevated;
      case 'outlined':
        return 'transparent';
      case 'surface':
      default:
        return theme.card;
    }
  };

  const getBorderColor = () => {
    switch (variant) {
      case 'elevated':
        return theme.glassBorderStrong;
      case 'glass':
      case 'outlined':
      case 'surface':
        return theme.glassBorder;
      default:
        return 'transparent';
    }
  };

  const getPadding = () => {
    switch (padding) {
      case 'none':
        return 0;
      case 'sm':
        return spacing.sm;
      case 'lg':
        return spacing.lg;
      case 'md':
      default:
        return spacing.md;
    }
  };

  const cardStyle: ViewStyle = {
    backgroundColor: getBackgroundColor(),
    borderColor: getBorderColor(),
    borderWidth: 1,
    borderRadius: variant === 'glass' || variant === 'elevated' ? 20 : borderRadius.lg,
    padding: getPadding(),
    ...(variant === 'glass' || variant === 'elevated'
      ? {
          shadowColor: theme.shadowColor,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: theme.isDark ? 0.22 : 0.04,
          shadowRadius: 14,
          elevation: 2,
        }
      : {}),
  };

  const isGlassVariant = variant === 'glass' || variant === 'elevated';

  if (onPress) {
    return (
      <Pressable
        onPressIn={() => {
          if (!reduceMotion) {
            pressScale.value = withSpring(0.98, CARD_SPRING_IN);
            pressOpacity.value = withSpring(activeOpacity, CARD_SPRING_IN);
          }
        }}
        onPressOut={() => {
          if (!reduceMotion) {
            pressScale.value = withSpring(1, CARD_SPRING_OUT);
            pressOpacity.value = withSpring(1, CARD_SPRING_OUT);
          }
        }}
        onPress={() => {
          triggerHaptic('light');
          onPress();
        }}
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
      >
        <Animated.View style={[styles.base, cardStyle, animatedPressStyle, style]}>
          {isGlassVariant && (
            <View
              pointerEvents="none"
              style={[styles.specularRim, { backgroundColor: theme.glassHighlight }]}
            />
          )}
          {children}
        </Animated.View>
      </Pressable>
    );
  }

  return (
    <View style={[styles.base, cardStyle, style]}>
      {isGlassVariant && (
        <View
          pointerEvents="none"
          style={[styles.specularRim, { backgroundColor: theme.glassHighlight }]}
        />
      )}
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
  },
  specularRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth * 2,
    zIndex: 1,
  },
});
