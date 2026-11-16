import React, { useEffect, useRef } from 'react';
import {
  Animated,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { Mic, Hourglass, Volume2, AlertCircle } from 'lucide-react-native';
import { useTheme } from '../../../constants/DesignTokens';

type ButtonStatus = 'IDLE' | 'LISTENING' | 'PROCESSING' | 'SPEAKING' | 'ERROR';

interface VoiceActivationButtonProps {
  onPress: () => void;
  status: ButtonStatus;
  disabled?: boolean;
  size?: number;
}

const STATUS_COLORS: Record<ButtonStatus, string> = {
  IDLE: '', // will use theme.accentPrimary at runtime
  LISTENING: '#22c55e',
  PROCESSING: '#f59e0b',
  SPEAKING: '#3b82f6',
  ERROR: '#ef4444',
};

const STATUS_LABELS: Record<ButtonStatus, string> = {
  IDLE: 'Activate voice assistant',
  LISTENING: 'Listening — tap to stop',
  PROCESSING: 'Processing speech',
  SPEAKING: 'Assistant is speaking',
  ERROR: 'Voice error — tap to retry',
};

export const VoiceActivationButton: React.FC<VoiceActivationButtonProps> = ({
  onPress,
  status,
  disabled = false,
  size = 72,
}) => {
  const theme = useTheme();
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const opacityAnim = useRef(new Animated.Value(0.6)).current;
  const pulseRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    if (status === 'LISTENING') {
      pulseRef.current = Animated.loop(
        Animated.parallel([
          Animated.sequence([
            Animated.timing(pulseAnim, {
              toValue: 1.35,
              duration: 800,
              useNativeDriver: true,
            }),
            Animated.timing(pulseAnim, {
              toValue: 1,
              duration: 800,
              useNativeDriver: true,
            }),
          ]),
          Animated.sequence([
            Animated.timing(opacityAnim, {
              toValue: 0,
              duration: 800,
              useNativeDriver: true,
            }),
            Animated.timing(opacityAnim, {
              toValue: 0.6,
              duration: 800,
              useNativeDriver: true,
            }),
          ]),
        ]),
      );
      pulseRef.current.start();
    } else {
      pulseRef.current?.stop();
      pulseAnim.setValue(1);
      opacityAnim.setValue(0);
    }

    return () => {
      pulseRef.current?.stop();
    };
  }, [status, pulseAnim, opacityAnim]);

  const bgColor = disabled
    ? theme.textMuted
    : status === 'IDLE'
    ? theme.accentPrimary
    : STATUS_COLORS[status];

  const ringColor =
    status === 'LISTENING' ? STATUS_COLORS.LISTENING : bgColor;

  const borderRadius = size / 2;

  return (
    <View
      style={[styles.wrapper, { width: size * 1.6, height: size * 1.6 }]}
      accessibilityRole="button"
      accessibilityLabel={STATUS_LABELS[status]}
      accessibilityState={{ disabled }}
    >
      {/* Pulsing ring */}
      <Animated.View
        style={[
          styles.ring,
          {
            width: size * 1.6,
            height: size * 1.6,
            borderRadius: (size * 1.6) / 2,
            borderColor: ringColor,
            transform: [{ scale: pulseAnim }],
            opacity: opacityAnim,
          },
        ]}
        pointerEvents="none"
      />

      <TouchableOpacity
        onPress={onPress}
        disabled={disabled}
        activeOpacity={0.8}
        style={[
          styles.button,
          {
            width: size,
            height: size,
            borderRadius,
            backgroundColor: bgColor,
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel={STATUS_LABELS[status]}
        accessibilityState={{ disabled }}
      >
        {status === 'IDLE' || status === 'LISTENING' ? (
          <Mic size={size * 0.42} color="#FFFFFF" />
        ) : status === 'PROCESSING' ? (
          <Hourglass size={size * 0.42} color="#FFFFFF" />
        ) : status === 'SPEAKING' ? (
          <Volume2 size={size * 0.42} color="#FFFFFF" />
        ) : (
          <AlertCircle size={size * 0.42} color="#FFFFFF" />
        )}
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    borderWidth: 2,
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
});
