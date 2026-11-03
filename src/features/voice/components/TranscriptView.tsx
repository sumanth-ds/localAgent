import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../constants/DesignTokens';

interface TranscriptViewProps {
  partialText: string;
  finalText?: string;
  isActive: boolean;
}

export const TranscriptView: React.FC<TranscriptViewProps> = ({
  partialText,
  finalText,
  isActive,
}) => {
  const theme = useTheme();
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const hasContent = isActive || !!partialText || !!finalText;

  useEffect(() => {
    if (hasContent) {
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
  }, [hasContent, fadeAnim]);

  if (!hasContent && !partialText && !finalText) {
    return null;
  }

  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
      {finalText ? (
        <Text
          style={[
            styles.finalText,
            { color: theme.textPrimary },
          ]}
        >
          {finalText}
        </Text>
      ) : null}

      {partialText ? (
        <View style={styles.partialRow}>
          <Text
            style={[
              styles.partialText,
              { color: theme.textSecondary },
            ]}
          >
            {partialText}
          </Text>
        </View>
      ) : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 4,
  },
  finalText: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 22,
  },
  partialRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  partialText: {
    fontSize: 14,
    fontStyle: 'italic',
    fontWeight: '400',
    lineHeight: 20,
    flex: 1,
  },
});
