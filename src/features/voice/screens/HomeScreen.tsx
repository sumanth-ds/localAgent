import React, { useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, FontFamily, FontSizes, FontWeights, LineHeights } from '../../../shared/theme';
import { SiriAudioWaveRibbon } from '../../../presentation/components/SiriAudioWaveRibbon';
import { AgentActionCard } from '../../../presentation/components/AgentActionCard';
import { UndoSnackbar } from '../../../shared/ui/Feedback/UndoSnackbar';
import { InteractiveVoiceOrb } from '../components/InteractiveVoiceOrb';
import { HighlightedTTSCard } from '../components/HighlightedTTSCard';
import { DeviceToggleCard } from '../../../presentation/components/DeviceToggleCard';
import { useVoiceAssistant, type UseVoiceAssistantOptions } from '../hooks/useVoiceAssistant';
import { useVoiceActionHandler } from '../hooks/useVoiceActionHandler';

export interface HomeScreenProps extends UseVoiceAssistantOptions {
  onTabChange?: (tab: 'chat' | 'voice' | 'settings') => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  active = true,
  assistantInvocationKey = 0,
  assistantTranscript = '',
  onAssistantInvocationHandled,
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const {
    controller,
    voiceState,
    streamingResponse,
    currentSpokenSentence,
    toggleMic,
  } = useVoiceAssistant({
    active,
    assistantInvocationKey,
    assistantTranscript,
    onAssistantInvocationHandled,
  });

  const {
    activeAction,
    undoVisible,
    undoMessage,
    confirmAction,
    dismissAction,
    dismissUndo,
  } = useVoiceActionHandler();

  // Derive state flags. attention / endpointing / follow_up / interrupted all
  // keep the microphone open, so they must read as "listening" in the UI.
  const isAttention = voiceState.status === 'attention';
  const isEndpointing = voiceState.status === 'endpointing';
  const isFollowUp = voiceState.status === 'follow_up';
  const isInterrupted = voiceState.status === 'interrupted';
  const isListening =
    voiceState.status === 'listening' || isAttention || isEndpointing || isFollowUp || isInterrupted;
  const isThinking = voiceState.status === 'thinking';
  const isSpeaking = voiceState.status === 'speaking';
  const isError = voiceState.status === 'error';
  const isActive = isListening || isSpeaking || isThinking;

  // Resolve spoken sentence for TTS card
  const getActiveSpokenSentence = (): string => {
    if (currentSpokenSentence && currentSpokenSentence.trim().length > 0) {
      return currentSpokenSentence.trim();
    }
    if (isSpeaking && voiceState.responseText) {
      const firstSentence = voiceState.responseText.split(/(?<=[.?!])\s+/)[0];
      return firstSentence || voiceState.responseText;
    }
    return '';
  };
  const activeSpokenSentence = getActiveSpokenSentence();

  // Last assistant reply, kept visible during the hands-free follow-up window
  // so the user can see the conversation is still open.
  const lastAssistantReply =
    isFollowUp && streamingResponse && streamingResponse.trim().length > 0
      ? streamingResponse.trim()
      : '';

  // User transcript shown below orb when listening/thinking
  const liveTranscript = 'transcript' in voiceState ? voiceState.transcript : '';
  const userTranscript =
    (isListening || isThinking) && liveTranscript && liveTranscript !== 'Listening...'
      ? liveTranscript
      : '';

  // ── Orb pulse animation ──────────────────────────────────────────────────
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pulseOpacity = useRef(new Animated.Value(0.18)).current;

  useEffect(() => {
    if (isActive) {
      const loopPulse = Animated.loop(
        Animated.sequence([
          Animated.parallel([
            Animated.timing(pulseAnim, { toValue: 1.35, duration: 1200, useNativeDriver: true }),
            Animated.timing(pulseOpacity, { toValue: 0.0, duration: 1200, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(pulseAnim, { toValue: 1, duration: 0, useNativeDriver: true }),
            Animated.timing(pulseOpacity, { toValue: 0.22, duration: 0, useNativeDriver: true }),
          ]),
        ])
      );
      loopPulse.start();
      return () => loopPulse.stop();
    } else {
      Animated.parallel([
        Animated.timing(pulseAnim, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.timing(pulseOpacity, { toValue: 0.06, duration: 400, useNativeDriver: true }),
      ]).start();
    }
  }, [isActive, pulseAnim, pulseOpacity]);

  // ── Transcript pill fade ─────────────────────────────────────────────────
  const transcriptOpacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(transcriptOpacity, {
      toValue: userTranscript ? 1 : 0,
      duration: 240,
      useNativeDriver: true,
    }).start();
  }, [userTranscript, transcriptOpacity]);

  // ── Wave ribbon opacity (always rendered, opacity-only transition) ───────
  const waveOpacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(waveOpacity, {
      toValue: isListening || isSpeaking ? 1 : 0,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, [isListening, isSpeaking, waveOpacity]);

  // Orb status color for pulse ring mapped from active theme
  const pulseColor = isSpeaking
    ? theme.accentSecondary
    : isThinking
    ? theme.accentWarning
    : isListening
    ? theme.accentPrimary
    : theme.accentPrimary;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={theme.isDark ? 'light-content' : 'dark-content'} />

      {/* ── Theme-aware ambient background ──────────────────────── */}
      <View
        style={[
          styles.bgGradient,
          {
            backgroundColor: theme.background,
          },
        ]}
      />

      {/* ── Top region: Voice Orb + Pulse ──────────────────────── */}
      <View style={[styles.topRegion, { paddingTop: insets.top > 0 ? insets.top + 16 : 28 }]}>
        <View style={styles.orbRegion}>
          <Animated.View
            style={[
              styles.pulseRing,
              {
                backgroundColor: pulseColor,
                transform: [{ scale: pulseAnim }],
                opacity: pulseOpacity,
              },
            ]}
          />
          {/* Secondary static glow */}
          <View style={[styles.staticGlow, { backgroundColor: pulseColor }]} />

          <InteractiveVoiceOrb
            status={voiceState.status}
            onPress={toggleMic}
            size={132}
          />
        </View>

        {/* User transcript pill — fades in below orb while listening / thinking */}
        <Animated.View style={[styles.transcriptPillWrap, { opacity: transcriptOpacity }]}>
          {Boolean(userTranscript) && (
            <View
              style={[
                styles.transcriptPill,
                {
                  backgroundColor: theme.isDark ? 'rgba(30, 41, 59, 0.85)' : 'rgba(255, 255, 255, 0.92)',
                  borderColor: theme.border,
                  shadowColor: theme.shadowColor,
                },
              ]}
            >
              <Text style={[styles.transcriptPillText, { color: theme.textPrimary }]} numberOfLines={2}>
                {userTranscript}
              </Text>
            </View>
          )}
        </Animated.View>
      </View>

      {/* ── Center region: Active TTS sentence card & Device Toggle Card ─ */}
      <View style={styles.centerRegion}>
        {isSpeaking && (
          <HighlightedTTSCard
            sentence={activeSpokenSentence}
            isVisible={isSpeaking && Boolean(activeSpokenSentence)}
          />
        )}

        {/* Hands-free continuation cue: keep the last answer visible while the
            mic stays open, so follow-up turns feel like one conversation. */}
        {isFollowUp && (
          <View
            style={[
              styles.followUpCard,
              {
                backgroundColor: theme.isDark ? 'rgba(30, 41, 59, 0.72)' : 'rgba(255, 255, 255, 0.9)',
                borderColor: theme.border,
                shadowColor: theme.shadowColor,
              },
            ]}
          >
            {Boolean(lastAssistantReply) && (
              <Text
                style={[styles.followUpReply, { color: theme.textSecondary }]}
                numberOfLines={3}
              >
                {lastAssistantReply}
              </Text>
            )}
            <View style={styles.followUpHintRow}>
              <View style={[styles.followUpDot, { backgroundColor: theme.accentPrimary }]} />
              <Text style={[styles.followUpHint, { color: theme.textMuted }]}>
                Listening for your reply…
              </Text>
            </View>
          </View>
        )}

        {/* Device Toggle Card: appears after toggle actions with live switch */}
        <DeviceToggleCard />
      </View>

      {/* ── Wave ribbon kept down at the bottom of the screen ──────── */}
      <Animated.View style={[styles.bottomWaveRibbonWrap, { opacity: waveOpacity }]}>
        <SiriAudioWaveRibbon status={voiceState.status} />
      </Animated.View>

      {/* ── Bottom action bar ────────────────────────────────────── */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom > 0 ? insets.bottom + 12 : 28 }]}>
        {/* AgentActionCard as absolute bottom overlay when confirmation needed */}
        {activeAction && activeAction.state === 'CONFIRMATION_REQUIRED' && (
          <View style={styles.agentCardWrap}>
            <AgentActionCard
              action={activeAction}
              onConfirm={confirmAction}
              onCancel={dismissAction}
            />
          </View>
        )}

        <Text style={[styles.hintText, { color: theme.textMuted }]}>
          {isSpeaking || isThinking
            ? 'tap orb to interrupt'
            : isFollowUp || isInterrupted
            ? 'speak anytime — tap to keep listening'
            : isListening
            ? 'tap orb to stop'
            : isError
            ? 'tap orb to retry'
            : 'tap orb to speak'}
        </Text>
      </View>

      {/* Undo Snackbar */}
      <UndoSnackbar
        visible={undoVisible}
        message={undoMessage}
        onUndo={() => {}}
        onDismiss={dismissUndo}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },

  // Ambient background layer
  bgGradient: {
    ...StyleSheet.absoluteFill,
  },

  // Top region hosting the Voice Orb
  topRegion: {
    alignItems: 'center',
    paddingHorizontal: 24,
    zIndex: 10,
  },

  // Orb + pulse layers
  orbRegion: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 190,
    height: 190,
  },
  pulseRing: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
  },
  staticGlow: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    opacity: 0.08,
  },

  // Bottom Wave Ribbon
  bottomWaveRibbonWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    width: '100%',
    marginBottom: 4,
    zIndex: 10,
  },

  // Transcript pill below orb
  transcriptPillWrap: {
    marginTop: 10,
    alignItems: 'center',
    paddingHorizontal: 16,
    width: '100%',
  },
  transcriptPill: {
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    maxWidth: 340,
    borderWidth: 1,
    elevation: 3,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
  },
  transcriptPillText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.base,
    fontWeight: FontWeights.regular,
    textAlign: 'center',
    lineHeight: LineHeights.base,
    letterSpacing: 0.1,
  },

  // Center region (TTS card overlay)
  centerRegion: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    zIndex: 20,
  },
  followUpCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 14,
    marginBottom: 12,
    elevation: 2,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
  },
  followUpReply: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.sm,
    marginBottom: 10,
  },
  followUpHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  followUpDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginRight: 8,
  },
  followUpHint: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.medium,
    letterSpacing: 0.4,
  },

  // Bottom bar
  bottomBar: {
    alignItems: 'center',
    paddingHorizontal: 24,
    zIndex: 10,
  },
  agentCardWrap: {
    width: '100%',
    marginBottom: 16,
  },
  hintText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.medium,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
});
