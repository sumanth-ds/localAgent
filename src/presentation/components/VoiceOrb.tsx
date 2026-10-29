import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Text } from 'react-native';
import { DesignTokens } from '../../constants/DesignTokens';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import type { ConversationStatus } from '../../types/voice';

interface VoiceOrbProps {
  status: ConversationStatus;
  rmsLevel?: number;
}

export const VoiceOrb: React.FC<VoiceOrbProps> = ({ status, rmsLevel: propRms }) => {
  const storeRms = useAudioVisualizerStore((s) => s.rmsLevel);
  const rmsLevel = propRms !== undefined ? propRms : storeRms;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (status === 'LISTENING') {
      Animated.spring(pulseAnim, {
        toValue: 1 + rmsLevel * 0.8,
        useNativeDriver: true,
      }).start();
    } else if (status === 'THINKING') {
      Animated.loop(
        Animated.timing(rotateAnim, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        })
      ).start();
    } else if (status === 'SPEAKING') {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.25, duration: 400, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 0.95, duration: 400, useNativeDriver: true }),
        ])
      ).start();
    } else {
      pulseAnim.setValue(1);
      rotateAnim.setValue(0);
    }
  }, [status, rmsLevel]);

  const getStatusColor = () => {
    switch (status) {
      case 'LISTENING':
        return '#06B6D4'; // Cyan
      case 'THINKING':
        return '#8B5CF6'; // Purple
      case 'EXECUTING_TOOL':
        return DesignTokens.colors.accentWarning; // Amber
      case 'SPEAKING':
        return DesignTokens.colors.accentSecondary; // Emerald Green
      case 'ERROR':
        return DesignTokens.colors.accentDanger;
      default:
        return DesignTokens.colors.accentPrimary;
    }
  };

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.container}>
      <Animated.View
        style={[
          styles.outerRing,
          {
            borderColor: getStatusColor(),
            transform: [{ scale: pulseAnim }, { rotate: status === 'THINKING' ? spin : '0deg' }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.innerOrb,
          {
            backgroundColor: getStatusColor(),
            transform: [{ scale: pulseAnim }],
          },
        ]}
      >
        <Text style={styles.statusLabel}>{status}</Text>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: 220,
    height: 220,
    justifyContent: 'center',
    alignItems: 'center',
  },
  outerRing: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    borderWidth: 2,
    borderStyle: 'dashed',
    opacity: 0.7,
  },
  innerOrb: {
    width: 140,
    height: 140,
    borderRadius: 70,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 10,
    shadowColor: '#6366F1',
    shadowOpacity: 0.5,
    shadowRadius: 20,
  },
  statusLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
});
