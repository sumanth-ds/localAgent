import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { DesignTokens, spacing } from '../../../shared/theme';
import { useAudioVisualizerStore } from '../../../state/useAudioVisualizerStore';

export interface VoiceBarWaveformProps {
  isListening: boolean;
  isSpeaking: boolean;
  isThinking: boolean;
}

// Symmetrical bar silhouette matching the reference UI:
// outer dots tapering up into a crisp central blue audio waveform.
const IDLE_BAR_WEIGHTS = [
  0.14, 0.14, 0.22, 0.42, 0.28, 0.56, 0.34, 0.72, 1.0,
  0.52, 0.74, 0.42, 0.56, 0.26, 0.38, 0.18, 0.14, 0.14,
] as const;

const MIN_BAR_HEIGHT = 5;
const MAX_BAR_HEIGHT = 44;

/**
 * Centered blue vertical-bar audio waveform displayed beneath the Voice Assistant
 * status subtitle, reactive to microphone/TTS RMS level.
 */
export const VoiceBarWaveform: React.FC<VoiceBarWaveformProps> = ({
  isListening,
  isSpeaking,
  isThinking,
}) => {
  const rmsLevel = useAudioVisualizerStore((s) => s.rmsLevel);
  const palette = DesignTokens.orb.palette;

  const barAnims = useRef<Animated.Value[]>(
    IDLE_BAR_WEIGHTS.map((w) => new Animated.Value(MIN_BAR_HEIGHT + w * (MAX_BAR_HEIGHT - MIN_BAR_HEIGHT) * 0.72))
  ).current;

  const phaseAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const isActive = isListening || isSpeaking || isThinking;
    if (!isActive) {
      phaseAnim.stopAnimation();
      IDLE_BAR_WEIGHTS.forEach((weight, idx) => {
        const restHeight = MIN_BAR_HEIGHT + weight * (MAX_BAR_HEIGHT - MIN_BAR_HEIGHT) * 0.72;
        Animated.timing(barAnims[idx], {
          toValue: restHeight,
          duration: 240,
          easing: Easing.out(Easing.ease),
          useNativeDriver: false,
        }).start();
      });
      return;
    }

    const loop = Animated.loop(
      Animated.timing(phaseAnim, {
        toValue: 1,
        duration: isThinking ? 1200 : 800,
        easing: Easing.linear,
        useNativeDriver: false,
      })
    );
    loop.start();

    const clampedRms = Math.min(1, Math.max(0.18, rmsLevel));
    const listenerId = phaseAnim.addListener(({ value }) => {
      barAnims.forEach((anim, idx) => {
        const baseWeight = IDLE_BAR_WEIGHTS[idx];
        // Outer dot bars stay compact; inner bars dance with RMS + phase wave
        const wave = 0.55 + 0.45 * Math.sin(value * Math.PI * 2 + idx * 0.65);
        const energy = isThinking ? 0.52 : clampedRms;
        const target =
          MIN_BAR_HEIGHT +
          baseWeight * (MAX_BAR_HEIGHT - MIN_BAR_HEIGHT) * (0.45 + energy * 0.65) * wave;
        anim.setValue(Math.max(MIN_BAR_HEIGHT, Math.min(MAX_BAR_HEIGHT, target)));
      });
    });

    return () => {
      loop.stop();
      phaseAnim.removeListener(listenerId);
    };
  }, [isListening, isSpeaking, isThinking, rmsLevel, barAnims, phaseAnim]);

  return (
    <View style={styles.container} pointerEvents="none" accessible={false}>
      {barAnims.map((anim, idx) => {
        const isEdgeDot = idx < 2 || idx >= IDLE_BAR_WEIGHTS.length - 2;
        return (
          <Animated.View
            key={idx}
            style={[
              styles.bar,
              {
                height: anim,
                backgroundColor: isEdgeDot ? palette.blueMid : palette.bluePrimary,
                opacity: isEdgeDot ? 0.78 : 0.95,
              },
            ]}
          />
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 1,
    height: MAX_BAR_HEIGHT + spacing.sm,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.md,
  },
  bar: {
    width: 4.5,
    borderRadius: 3,
    minHeight: MIN_BAR_HEIGHT,
  },
});
