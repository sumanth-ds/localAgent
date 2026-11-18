import React, { useEffect, useRef } from 'react';
import { Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import { useTheme, FontFamily, FontSizes, FontWeights, LineHeights } from '../../theme';

export interface UndoSnackbarProps {
  visible: boolean;
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
}

export const UndoSnackbar: React.FC<UndoSnackbarProps> = ({
  visible,
  message,
  onUndo,
  onDismiss,
}) => {
  const theme = useTheme();
  const slideAnim = useRef(new Animated.Value(80)).current;
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (visible) {
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }).start();

      const timer = setTimeout(() => {
        onDismissRef.current?.();
      }, 5000);

      return () => clearTimeout(timer);
    } else {
      Animated.timing(slideAnim, {
        toValue: 80,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, slideAnim]);

  if (!visible) return null;

  return (
    <Animated.View
      style={[
        styles.container,
        {
          backgroundColor: theme.surfaceElevated,
          borderColor: theme.accentPrimary,
          shadowColor: theme.shadowColor,
          transform: [{ translateY: slideAnim }],
        },
      ]}
    >
      <Text style={[styles.message, { color: theme.textPrimary }]} numberOfLines={1}>
        {message}
      </Text>
      <TouchableOpacity
        style={[styles.undoBtn, { backgroundColor: theme.accentPrimary }]}
        onPress={onUndo}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Undo previous action"
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <Text style={[styles.undoText, { color: theme.primaryActionText }]}>UNDO</Text>
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 75,
    left: 16,
    right: 16,
    borderRadius: 8,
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
    borderRadius: 6,
  },
  undoText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.sm,
  },
});
