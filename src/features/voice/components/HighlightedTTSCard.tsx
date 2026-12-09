import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Animated, type TextStyle } from 'react-native';
import {
  DesignTokens,
  FontFamily,
  FontSizes,
  FontWeights,
  LetterSpacings,
  LineHeights,
  spacing,
} from '../../../shared/theme';

export interface HighlightedTTSCardProps {
  /** The sentence currently being spoken (not the whole answer). */
  sentence: string;
  isVisible: boolean;
  onWordChange?: (word: string) => void;
}

/** Remove markdown so spoken text reads like natural prose. */
const formatSpokenText = (value: string): string =>
  value
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^[\s>*+\-]+/gm, '')
    .replace(/[*_~#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Approximate how long a word takes to speak. Gives the highlight a natural,
 * speech-like cadence instead of a mechanical fixed tick.
 */
const wordDurationMs = (word: string): number => {
  const letters = word.replace(/[^A-Za-z0-9']/g, '').length;
  return Math.min(420, Math.max(150, 70 + letters * 55));
};

/**
 * Shows only the sentence that is currently being spoken and walks a highlight
 * across its words. Deliberately chrome-free so it blends into the voice UI
 * rather than looking like a floating notification card.
 */
export const HighlightedTTSCard: React.FC<HighlightedTTSCardProps> = ({
  sentence,
  isVisible,
  onWordChange,
}) => {
  const [currentWordIndex, setCurrentWordIndex] = useState(0);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const riseAnim = useRef(new Animated.Value(10)).current;

  const spokenSentence = useMemo(() => formatSpokenText(sentence || ''), [sentence]);
  const words = useMemo(
    () => (spokenSentence ? spokenSentence.split(/\s+/).filter(Boolean) : []),
    [spokenSentence]
  );

  // Fade/slide the active sentence in and out with the voice.
  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: isVisible && words.length > 0 ? 1 : 0,
        duration: isVisible ? 200 : 160,
        useNativeDriver: true,
      }),
      Animated.timing(riseAnim, {
        toValue: isVisible && words.length > 0 ? 0 : 8,
        duration: isVisible ? 220 : 160,
        useNativeDriver: true,
      }),
    ]).start();
  }, [isVisible, words.length, fadeAnim, riseAnim]);

  // Word-by-word highlight ticker driven by estimated speech pacing.
  useEffect(() => {
    setCurrentWordIndex(0);
    if (!isVisible || words.length === 0) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let index = 0;

    onWordChange?.(words[0]);

    const advance = () => {
      if (cancelled || index >= words.length - 1) return;
      timer = setTimeout(() => {
        if (cancelled) return;
        index += 1;
        setCurrentWordIndex(index);
        onWordChange?.(words[index]);
        advance();
      }, wordDurationMs(words[index]));
    };

    advance();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [spokenSentence, isVisible]);

  if (words.length === 0) return null;

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: fadeAnim,
          transform: [{ translateY: riseAnim }],
        },
      ]}
      accessibilityLiveRegion="polite"
      accessibilityLabel={spokenSentence}
    >
      <View style={styles.wordsRow}>
        {words.map((word, index) => {
          const isCurrent = index === currentWordIndex;
          const isSpoken = index < currentWordIndex;
          return (
            <Text
              key={`${word}-${index}`}
              style={[
                styles.word,
                {
                  color: isCurrent
                    ? DesignTokens.orb.palette.cyan
                    : isSpoken
                      ? DesignTokens.orb.palette.blueIce
                      : DesignTokens.orb.palette.slateLight,
                  opacity: isCurrent ? 1 : isSpoken ? 0.9 : 0.72,
                  fontWeight: isCurrent
                    ? (FontWeights.semibold as TextStyle['fontWeight'])
                    : (FontWeights.regular as TextStyle['fontWeight']),
                },
              ]}
            >
              {word}
            </Text>
          );
        })}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    maxWidth: 380,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  wordsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
  },
  word: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.lg,
    lineHeight: LineHeights.lg,
    letterSpacing: LetterSpacings.wide,
    marginRight: spacing.xs,
  },
});
