import React, { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, Modal } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme';
import type { ToolCallPayload } from '../../../types/tools';
import { AppButton } from '../Button/AppButton';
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
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={[styles.overlay, { backgroundColor: theme.glassOverlay }]}>
        <Animated.View
          style={[
            styles.dialog,
            {
              backgroundColor: theme.glassBgElevated,
              borderColor: theme.glassBorder,
              shadowColor: theme.shadowColor,
            },
            dialogAnimStyle,
          ]}
        >
          <View style={styles.header}>
            <Text style={styles.warningIcon}>⚠️</Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>Confirm action</Text>
          </View>

          <Text style={[styles.description, { color: theme.textSecondary }]}>
            Review what the assistant is about to do:
          </Text>

          <View style={[styles.payloadBox, { backgroundColor: theme.glassBgSecondary, borderColor: theme.glassBorder }]}>
            <Text style={[styles.toolName, { color: theme.textPrimary }]}>Action: {toolCall.tool}</Text>
            <Text style={[styles.params, { color: theme.textSecondary }]}>{JSON.stringify(toolCall.params, null, 2)}</Text>
          </View>

          <Text style={[styles.timerText, { color: theme.textSecondary }]}>
            Closes in <Text style={[styles.countdown, { color: theme.accentWarning }]}>{countdown}s</Text>
          </Text>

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
    marginBottom: 10,
    gap: 8,
  },
  warningIcon: {
    fontSize: 22,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  description: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
  },
  payloadBox: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 14,
  },
  toolName: {
    fontWeight: '700',
    fontSize: 13,
    marginBottom: 6,
  },
  params: {
    fontFamily: 'monospace',
    fontSize: 11,
  },
  timerText: {
    fontSize: 12,
    textAlign: 'right',
    marginBottom: 16,
  },
  countdown: {
    fontWeight: '700',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
  },
  button: {
    flex: 1,
  },
});
