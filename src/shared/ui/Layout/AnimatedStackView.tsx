import React, { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useReduceMotion } from '../hooks/useReduceMotion';

export interface AnimatedStackViewProps {
  /** Changing this key triggers a smooth directional transition. */
  transitionKey: string;
  direction?: 'forward' | 'back';
  children: React.ReactNode;
  style?: ViewStyle;
}

const STACK_SPRING = {
  damping: 26,
  stiffness: 300,
  mass: 0.85,
  overshootClamping: true,
};

/**
 * Lightweight Reanimated 4 stack transition container for nested screens
 * (Settings categories, Skills Hub sub-views) without native navigator overhead.
 */
export const AnimatedStackView: React.FC<AnimatedStackViewProps> = ({
  transitionKey,
  direction = 'forward',
  children,
  style,
}) => {
  const reduceMotion = useReduceMotion();
  const { width: screenWidth } = useWindowDimensions();
  const progress = useSharedValue(1);
  const startOffset = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      progress.value = 1;
      startOffset.value = 0;
      return;
    }

    const offsetRatio = direction === 'forward' ? 0.16 : -0.12;
    startOffset.value = Math.min(48, screenWidth * Math.abs(offsetRatio)) * Math.sign(offsetRatio);
    progress.value = 0;
    progress.value = withSpring(1, STACK_SPRING);
    startOffset.value = withTiming(0, {
      duration: 210,
      easing: Easing.out(Easing.cubic),
    });
  }, [direction, progress, reduceMotion, screenWidth, startOffset, transitionKey]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0.85, 1], Extrapolation.CLAMP),
    transform: [{ translateX: startOffset.value }],
  }));

  return (
    <Animated.View style={[styles.container, animatedStyle, style]}>
      {children}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
