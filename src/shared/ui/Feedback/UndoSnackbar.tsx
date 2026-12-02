import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Text, StyleSheet, TouchableOpacity } from 'react-native';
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
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useTheme, FontFamily, FontSizes, FontWeights, LineHeights } from '../../theme';
import { triggerHaptic } from '../../utils/haptics';
import { useReduceMotion } from '../hooks/useReduceMotion';

export interface UndoSnackbarProps {
  visible: boolean;
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
}

const SNACKBAR_SPRING = { damping: 22, stiffness: 280, mass: 0.85 };

export const UndoSnackbar: React.FC<UndoSnackbarProps> = ({
  visible,
  message,
  onUndo,
  onDismiss,
}) => {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  const [isRendered, setIsRendered] = useState(visible);
  const translateY = useSharedValue(visible ? 0 : 88);
  const opacity = useSharedValue(visible ? 1 : 0);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (visible) {
      setIsRendered(true);
      if (reduceMotion) {
        translateY.value = 0;
        opacity.value = 1;
      } else {
        translateY.value = withSpring(0, SNACKBAR_SPRING);
        opacity.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.ease) });
      }

      const timer = setTimeout(() => {
        onDismissRef.current?.();
      }, 5000);

      return () => clearTimeout(timer);
    } else if (isRendered) {
      if (reduceMotion) {
        translateY.value = 88;
        opacity.value = 0;
        setIsRendered(false);
      } else {
        opacity.value = withTiming(0, { duration: 160, easing: Easing.in(Easing.ease) });
        translateY.value = withTiming(
          88,
          { duration: 190, easing: Easing.in(Easing.cubic) },
          (finished) => {
            if (finished) {
              runOnJS(setIsRendered)(false);
            }
          }
        );
      }
    }
  }, [isRendered, opacity, reduceMotion, translateY, visible]);

  const swipeDismissGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(visible && !reduceMotion)
        .activeOffsetY([10, 10])
        .onUpdate((event) => {
          if (event.translationY > 0) {
            translateY.value = event.translationY;
            opacity.value = interpolate(
              event.translationY,
              [0, 72],
              [1, 0.25],
              Extrapolation.CLAMP
            );
          }
        })
        .onEnd((event) => {
          if (event.translationY > 36 || event.velocityY > 400) {
            runOnJS(onDismissRef.current)();
          } else {
            translateY.value = withSpring(0, SNACKBAR_SPRING);
            opacity.value = withTiming(1, { duration: 150 });
          }
        }),
    [opacity, reduceMotion, translateY, visible]
  );

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  if (!isRendered) return null;

  return (
    <GestureDetector gesture={swipeDismissGesture}>
      <Animated.View
        style={[
          styles.container,
          {
            backgroundColor: theme.surfaceElevated,
            borderColor: theme.accentPrimary,
            shadowColor: theme.shadowColor,
          },
          animatedStyle,
        ]}
      >
        <Text style={[styles.message, { color: theme.textPrimary }]} numberOfLines={1}>
          {message}
        </Text>
        <TouchableOpacity
          style={[styles.undoBtn, { backgroundColor: theme.accentPrimary }]}
          onPress={() => {
            triggerHaptic('light');
            onUndo();
          }}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Undo previous action"
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text style={[styles.undoText, { color: theme.primaryActionText }]}>UNDO</Text>
        </TouchableOpacity>
      </Animated.View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 75,
    left: 16,
    right: 16,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    elevation: 8,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    zIndex: 9999,
  },
  message: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sub,
    fontWeight: FontWeights.medium,
    lineHeight: LineHeights.sub,
    flex: 1,
    marginRight: 8,
  },
  undoBtn: {
    minHeight: 48,
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  undoText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.sm,
  },
});
