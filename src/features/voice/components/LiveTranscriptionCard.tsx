import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import { useTheme, VoiceTypography, FontFamily, FontSizes, FontWeights, LineHeights } from '../../../shared/theme';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';
import type { ConversationStatus } from '../../../types/voice';
import type { VoiceState } from '../../../types/voiceSessionState';

export interface LiveTranscriptionCardProps {
  status: ConversationStatus | VoiceState['status'];
  userTranscript?: string;
  spokenSentence?: string;
  errorMessage?: string;
  onRetry?: () => void;
}

export const LiveTranscriptionCard: React.FC<LiveTranscriptionCardProps> = ({
  status,
  userTranscript = '',
  spokenSentence = '',
  errorMessage,
  onRetry,
}) => {
  const theme = useTheme();
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const isListening = status === 'listening';
  const isThinking = status === 'thinking';
  const isSpeaking = status === 'speaking';
  const isError = status === 'error';

  // Animate fade when the spoken sentence changes
  useEffect(() => {
    if (spokenSentence) {
      Animated.sequence([
        Animated.timing(fadeAnim, {
          toValue: 0.35,
          duration: 100,
          useNativeDriver: true,
        }),
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [spokenSentence, fadeAnim]);

  const hasUserTranscript =
    (isListening || isThinking) &&
    Boolean(userTranscript) &&
    userTranscript !== 'Listening...';

  const hasSpokenSentence = isSpeaking && Boolean(spokenSentence);

  // When TTS is active, HighlightedTTSCard in HomeScreen handles display
  if (hasSpokenSentence) {
    return null;
  }

  return (
    <View style={styles.container}>
      {/* 1. User Live Transcript — floating text, no pill/badge */}
      {hasUserTranscript && (
        <Text
          style={styles.transcriptFloating}
          numberOfLines={2}
          ellipsizeMode="tail"
        >
          {userTranscript}
        </Text>
      )}

      {/* 2. Error Recovery Notice — dark rounded card */}
      {isError && errorMessage && (
        <View style={styles.errorCard}>
          <Text style={[styles.errorText, { color: theme.accentDanger }]}>
            {errorMessage}
          </Text>
          {onRetry && (
            <TouchableOpacity
              onPress={onRetry}
              style={[styles.retryBtn, { backgroundColor: `${theme.accentPrimary}15` }]}
              accessibilityRole="button"
              accessibilityLabel="Retry voice action"
              activeOpacity={0.7}
            >
              <Text style={[styles.retryBtnText, { color: theme.accentPrimary }]}>
                Tap to Retry
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    minHeight: 60,
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginVertical: 12,
  },
  transcriptFloating: {
    fontSize: 17,
    color: 'rgba(255,255,255,0.75)',
    fontStyle: 'italic',
    textAlign: 'center',
  },
  errorCard: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: 'rgba(30,30,40,0.85)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  errorText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.base,
    lineHeight: LineHeights.base,
    textAlign: 'center',
    marginBottom: 10,
  },
  retryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 16,
  },
  retryBtnText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.base,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.base,
  },
});
