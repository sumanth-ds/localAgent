import React, { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme';
import { useReduceMotion } from '../hooks/useReduceMotion';

export interface AnimatedOverlayProps {
  visible: boolean;
  children: React.ReactNode;
  variant?: 'slide-up' | 'slide-right' | 'fade';
  style?: ViewStyle;
}

const OVERLAY_SPRING = {
  damping: 26,
  stiffness: 280,
  mass: 0.88,
  overshootClamping: true,
};

/**
 * In-tree Reanimated 4 full-screen overlay that avoids Android native <Modal>
 * window creation jank while delivering 60/120fps interruptible transitions.
 */
export const AnimatedOverlay: React.FC<AnimatedOverlayProps> = ({
  visible,
  children,
  variant = 'slide-up',
  style,
}) => {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [isMounted, setIsMounted] = useState(visible);
  const progress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    if (visible) {
      setIsMounted(true);
      if (reduceMotion) {
        progress.value = 1;
      } else {
        progress.value = withSpring(1, OVERLAY_SPRING);
      }
    } else if (isMounted) {
      if (reduceMotion) {
        progress.value = 0;
        setIsMounted(false);
      } else {
        progress.value = withTiming(
          0,
          { duration: 210, easing: Easing.in(Easing.cubic) },
          (finished) => {
            if (finished) {
              runOnJS(setIsMounted)(false);
            }
          }
        );
      }
    }
  }, [isMounted, progress, reduceMotion, visible]);

  const animatedStyle = useAnimatedStyle(() => {
    const opacity = interpolate(progress.value, [0, 1], [0, 1], Extrapolation.CLAMP);

    if (variant === 'fade') {
      return { opacity };
    }

    if (variant === 'slide-right') {
      const translateX = interpolate(
        progress.value,
        [0, 1],
        [screenWidth, 0],
        Extrapolation.CLAMP
      );
      return {
        opacity,
        transform: [{ translateX }],
      };
    }

    const translateY = interpolate(
      progress.value,
      [0, 1],
      [Math.min(screenHeight * 0.14, 96), 0],
      Extrapolation.CLAMP
    );
    return {
      opacity,
      transform: [{ translateY }],
    };
  });

  if (!isMounted) {
    return null;
  }

  return (
    <Animated.View
      style={[
        styles.overlay,
        { backgroundColor: theme.background },
        animatedStyle,
        style,
      ]}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityViewIsModal={visible}
    >
      {children}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 50,
    elevation: 16,
  },
});
