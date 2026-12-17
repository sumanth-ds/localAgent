import React, { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, Modal, ScrollView } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTheme, DesignTokens } from '../../theme';
import type { ToolCallPayload } from '../../../types/tools';
import { AppButton } from '../Button/AppButton';
import { AppIcon } from '../Icon/AppIcon';
import { triggerHaptic } from '../../utils/haptics';
import { useReduceMotion } from '../hooks/useReduceMotion';

export interface ConfirmationModalProps {
  visible: boolean;
  toolCall: ToolCallPayload | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  visible,
  toolCall,
  onConfirm,
  onCancel,
}) => {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  const [countdown, setCountdown] = useState(10);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const dialogScale = useSharedValue(0.94);
  const dialogOpacity = useSharedValue(0);

  useEffect(() => {
    if (!visible) {
      setCountdown(10);
      dialogScale.value = 0.94;
      dialogOpacity.value = 0;
      return;
    }

    triggerHaptic('medium');
    if (reduceMotion) {
      dialogScale.value = 1;
      dialogOpacity.value = 1;
    } else {
      dialogScale.value = withSpring(1, { damping: 22, stiffness: 320, mass: 0.8 });
      dialogOpacity.value = withTiming(1, { duration: 160, easing: Easing.out(Easing.ease) });
    }

    setCountdown(10);
    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onCancelRef.current?.(); // Automatic cancel upon timeout
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [dialogOpacity, dialogScale, reduceMotion, visible]);

  const dialogAnimStyle = useAnimatedStyle(() => ({
    opacity: dialogOpacity.value,
    transform: [{ scale: dialogScale.value }],
  }));

  if (!toolCall) return null;

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={[styles.overlay, { backgroundColor: theme.glassOverlay }]}>
        <Animated.View
          style={[
            styles.dialog,
            {
              backgroundColor: theme.glassTintElevated,
              borderColor: theme.glassBorderStrong,
              shadowColor: theme.shadowColor,
              overflow: 'hidden',
            },
            dialogAnimStyle,
          ]}
        >
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: StyleSheet.hairlineWidth * 2,
              backgroundColor: theme.glassHighlight,
            }}
          />
          <View style={styles.header}>
            <View
              style={[
                styles.iconBox,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                },
              ]}
            >
              <AppIcon name="alert" size={20} color={theme.accentWarning} strokeWidth={2} />
            </View>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Confirm action</Text>
            <View
              style={[
                styles.timerBadge,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.countdown, { color: theme.accentWarning }]}>
                {countdown}s
              </Text>
            </View>
          </View>

          <Text style={[styles.description, { color: theme.textSecondary }]}>
            Review what the assistant is about to do:
          </Text>

          <View
            style={[
              styles.payloadBox,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.toolName, { color: theme.textPrimary }]}>
              {toolCall.tool.replace(/_/g, ' ')}
            </Text>
            <ScrollView style={styles.paramsScroll} showsVerticalScrollIndicator={false}>
              <Text style={[styles.params, { color: theme.textSecondary }]}>
                {JSON.stringify(toolCall.params, null, 2)}
              </Text>
            </ScrollView>
          </View>

          <View style={styles.buttonRow}>
            <AppButton
              title="Cancel"
              variant="secondary"
              onPress={onCancel}
              style={styles.button}
            />
            <AppButton
              title="Continue"
              variant="danger"
              onPress={onConfirm}
              style={styles.button}
            />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 10,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  timerBadge: {
    paddingHorizontal: DesignTokens.spacing.sm,
    paddingVertical: DesignTokens.spacing.xs,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 14,
  },
  payloadBox: {
    padding: 12,
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    marginBottom: 18,
  },
  toolName: {
    fontWeight: '700',
    fontSize: 13,
    textTransform: 'capitalize',
    marginBottom: 6,
  },
  paramsScroll: {
    maxHeight: 140,
  },
  params: {
    fontFamily: 'monospace',
    fontSize: 11,
    lineHeight: 16,
  },
  countdown: {
    fontSize: 12,
    fontWeight: '700',
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  button: {
    flex: 1,
    minWidth: 110,
  },
});
