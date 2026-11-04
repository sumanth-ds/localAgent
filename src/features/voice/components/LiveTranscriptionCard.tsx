import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import { useTheme } from '../../../shared/theme';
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
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)',
              borderColor: theme.isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(0, 0, 0, 0.07)',
            },
          ]}
        >
          <View style={styles.cardHeader}>
            <AppIcon name="mic" size={14} color={theme.accentPrimary} />
            <Text style={[styles.cardHeaderLabel, { color: theme.textSecondary }]}>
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
            styles.card,
            {
              backgroundColor: theme.isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)',
              borderColor: theme.isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)',
              opacity: fadeAnim,
            },
          ]}
        >
          <View style={styles.cardHeader}>
            <AppIcon name="sparkles" size={14} color={theme.accentSecondary} />
            <Text style={[styles.cardHeaderLabel, { color: theme.accentSecondary }]}>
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
    minHeight: 110,
    justifyContent: 'center',
    marginVertical: 10,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 6,
  },
  cardHeaderLabel: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  transcriptionText: {
    fontSize: 17,
    lineHeight: 25,
    fontWeight: '500',
  },
  sentenceText: {
    fontSize: 19,
    lineHeight: 27,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  errorCard: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  errorText: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 10,
  },
  retryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 16,
  },
  retryBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
