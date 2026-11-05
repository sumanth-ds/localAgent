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

  return (
    <View style={styles.container}>
      {/* 1. User Live Speech Bubble */}
      {hasUserTranscript && (
        <View style={styles.ambientSection}>
          <View
            style={[
              styles.ambientPill,
              {
                backgroundColor: theme.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)',
              },
            ]}
          >
            <AppIcon name="mic" size={12} color={theme.accentPrimary} />
            <Text style={[styles.ambientPillText, { color: theme.textSecondary }]}>
              You
            </Text>
          </View>
          <Text style={[styles.transcriptionText, { color: theme.textPrimary }]}>
            {userTranscript}
          </Text>
        </View>
      )}

      {/* 2. Assistant Response: Currently Spoken Sentence Only */}
      {hasSpokenSentence && (
        <Animated.View
          style={[
            styles.ambientSection,
            {
              opacity: fadeAnim,
            },
          ]}
        >
          <View
            style={[
              styles.ambientPill,
              {
                backgroundColor: theme.isDark ? 'rgba(99, 102, 241, 0.12)' : 'rgba(99, 102, 241, 0.08)',
              },
            ]}
          >
            <AppIcon name="sparkles" size={12} color={theme.accentSecondary} />
            <Text style={[styles.ambientPillText, { color: theme.accentSecondary }]}>
              Assistant
            </Text>
          </View>
          <Text style={[styles.sentenceText, { color: theme.textPrimary }]}>
            {spokenSentence}
          </Text>
        </Animated.View>
      )}

      {/* 3. Error Recovery Notice */}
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
    minHeight: 100,
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginVertical: 12,
  },
  ambientSection: {
    width: '100%',
    maxWidth: 480,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  ambientPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    marginBottom: 10,
    gap: 5,
  },
  ambientPillText: {
    ...VoiceTypography.pillLabel,
  },
  transcriptionText: {
    ...VoiceTypography.transcription,
  },
  sentenceText: {
    ...VoiceTypography.spokenSentence,
  },
  errorCard: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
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
