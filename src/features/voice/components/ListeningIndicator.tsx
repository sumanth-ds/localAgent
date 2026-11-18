import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useAudioVisualizerStore } from '../../../state/useAudioVisualizerStore';
import { useTheme } from '../../../shared/theme';

interface ListeningIndicatorProps {
  isListening: boolean;
  audioLevel?: number; // 0.0 to 1.0
}

const BAR_COUNT = 5;
const BAR_MIN_HEIGHT = 4;
const BAR_MAX_HEIGHT = 32;
// Stagger delays per bar (ms)
const STAGGER_DELAYS = [0, 120, 240, 120, 0];
const CYCLE_DURATION = 600;

export const ListeningIndicator: React.FC<ListeningIndicatorProps> = ({
  isListening,
  audioLevel,
}) => {
  const theme = useTheme();
  const storeLevel = useAudioVisualizerStore((s) => s.rmsLevel);
  const level = audioLevel !== undefined ? audioLevel : storeLevel;

  // One animated value per bar — drives height
  const anims = useRef<Animated.Value[]>(
    Array.from({ length: BAR_COUNT }, () => new Animated.Value(BAR_MIN_HEIGHT)),
  ).current;

  const loopRefs = useRef<(Animated.CompositeAnimation | null)[]>(
    Array(BAR_COUNT).fill(null),
  );

  useEffect(() => {
    if (!isListening) {
      loopRefs.current.forEach((loop) => loop?.stop());
      anims.forEach((anim) => {
        Animated.timing(anim, {
          toValue: BAR_MIN_HEIGHT,
          duration: 200,
          useNativeDriver: false,
        }).start();
      });
      return;
    }

    const clampedLevel = Math.min(1, Math.max(0, level));
    const targetHeight = BAR_MIN_HEIGHT + clampedLevel * (BAR_MAX_HEIGHT - BAR_MIN_HEIGHT);

    anims.forEach((anim, index) => {
      loopRefs.current[index]?.stop();
      // Each bar oscillates to a slightly different height with its stagger
      const barPeak = Math.max(
        BAR_MIN_HEIGHT + 4,
        targetHeight * (0.5 + 0.5 * Math.sin((index / BAR_COUNT) * Math.PI)),
      );

      const loop = Animated.loop(
        Animated.sequence([
          Animated.delay(STAGGER_DELAYS[index]),
          Animated.timing(anim, {
            toValue: barPeak,
            duration: CYCLE_DURATION,
            useNativeDriver: false,
          }),
          Animated.timing(anim, {
            toValue: BAR_MIN_HEIGHT,
            duration: CYCLE_DURATION,
            useNativeDriver: false,
          }),
        ]),
      );
      loopRefs.current[index] = loop;
      loop.start();
    });

    return () => {
      loopRefs.current.forEach((loop) => loop?.stop());
    };
  }, [isListening, level, anims]);

  return (
    <View style={styles.container}>
      {anims.map((anim, index) => (
        <Animated.View
          key={index}
          style={[
            styles.bar,
            {
              height: anim,
              backgroundColor: isListening ? theme.accentSecondary : theme.textMuted,
            },
          ]}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: BAR_MAX_HEIGHT + 4,
  },
  bar: {
    width: 4,
    borderRadius: 2,
  },
});
