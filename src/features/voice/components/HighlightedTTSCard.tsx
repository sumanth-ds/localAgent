import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
} from 'react-native';
import { useTheme, FontFamily, FontSizes, FontWeights, LineHeights } from '../../../shared/theme';

export interface HighlightedTTSCardProps {
  sentence: string;
  isVisible: boolean;
  onWordChange?: (word: string) => void;
}

export const HighlightedTTSCard: React.FC<HighlightedTTSCardProps> = ({
  sentence,
  isVisible,
  onWordChange,
}) => {
  const theme = useTheme();
  const [currentWordIndex, setCurrentWordIndex] = useState(0);
  const cardAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.92)).current;
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const words = sentence
    ? sentence.trim().split(/\s+/).filter((w) => w.length > 0)
    : [];

  // Reset word index when sentence changes
  useEffect(() => {
    setCurrentWordIndex(0);
  }, [sentence]);

  // Animate card in/out
  useEffect(() => {
    if (isVisible) {
      Animated.parallel([
        Animated.spring(cardAnim, {
          toValue: 1,
          useNativeDriver: true,
          damping: 18,
          stiffness: 180,
          mass: 0.8,
        }),
        Animated.spring(scaleAnim, {
          toValue: 1,
          useNativeDriver: true,
          damping: 18,
          stiffness: 180,
          mass: 0.8,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(cardAnim, {
          toValue: 0,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.timing(scaleAnim, {
          toValue: 0.92,
          duration: 220,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [isVisible, cardAnim, scaleAnim]);

  // Word-by-word highlight ticker
  useEffect(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    if (!isVisible || words.length === 0) return;

    intervalRef.current = setInterval(() => {
      setCurrentWordIndex((prev) => {
        const next = prev + 1;
        if (next < words.length) {
          onWordChange?.(words[next]);
          return next;
        }
        // Stop at last word
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
        return prev;
      });
    }, 300);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
    // Restart ticker when sentence or visibility changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sentence, isVisible]);

  if (words.length === 0) return null;

  return (
    <Animated.View
      style={[
        styles.card,
        {
          opacity: cardAnim,
          transform: [{ scale: scaleAnim }],
          backgroundColor: theme.isDark ? 'rgba(30, 41, 59, 0.82)' : 'rgba(255, 255, 255, 0.92)',
          borderColor: theme.border,
          shadowColor: theme.shadowColor,
        },
      ]}
    >
      <View style={styles.wordsRow}>
        {words.map((word, index) => {
          const isCurrentWord = index === currentWordIndex;
          const isPastWord = index < currentWordIndex;
          return (
            <Animated.Text
              key={`${word}-${index}`}
              style={[
                styles.word,
                {
                  color: isCurrentWord
                    ? theme.textPrimary
                    : isPastWord
                    ? theme.textSecondary
                    : theme.textMuted,
                  fontWeight: isCurrentWord ? (FontWeights.bold as any) : (FontWeights.regular as any),
                },
                isCurrentWord && {
                  transform: [{ scale: 1.05 }],
                },
              ]}
            >
              {word}{' '}
            </Animated.Text>
          );
        })}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    marginHorizontal: 20,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 8,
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
    letterSpacing: 0.2,
  },
});
