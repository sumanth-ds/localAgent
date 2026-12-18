import React, { useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import {
  DesignTokens,
  spacing,
  borderRadius,
  FontFamily,
  FontSizes,
  FontWeights,
  LetterSpacings,
  LineHeights,
  useTheme,
} from '../../../shared/theme';
import { AgentActionCard } from '../../../presentation/components/AgentActionCard';
import { AppIcon } from '../../../shared/ui/Icon/AppIcon';
import { triggerHaptic } from '../../../shared/utils/haptics';
import { InteractiveVoiceOrb } from '../components/InteractiveVoiceOrb';
import { VoiceWaveBackdrop } from '../components/VoiceWaveBackdrop';
import { VoiceBarWaveform } from '../components/VoiceBarWaveform';
import { HighlightedTTSCard } from '../components/HighlightedTTSCard';
import { DeviceToggleCard } from '../../../presentation/components/DeviceToggleCard';
import { useVoiceAssistant, type UseVoiceAssistantOptions } from '../hooks/useVoiceAssistant';
import { useVoiceActionHandler } from '../hooks/useVoiceActionHandler';

export interface HomeScreenProps extends UseVoiceAssistantOptions {
  onBackToChat?: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  active = true,
  assistantInvocationKey = 0,
  assistantTranscript = '',
  onAssistantInvocationHandled,
  onBackToChat,
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const orbSize = Math.min(168, screenWidth * 0.42);
  const voicePalette = DesignTokens.orb.palette;

  const { voiceState, streamingResponse, currentSpokenSentence, toggleMic } = useVoiceAssistant({
    active,
    assistantInvocationKey,
    assistantTranscript,
    onAssistantInvocationHandled,
  });

  const { activeAction, confirmAction, selectCandidate, dismissAction } =
    useVoiceActionHandler();

  // Derive state flags. attention / endpointing / follow_up / interrupted all
  // keep the microphone open, so they must read as "listening" in the UI.
  const isFollowUp = voiceState.status === 'follow_up';
  const isInterrupted = voiceState.status === 'interrupted';
  const isListening =
    voiceState.status === 'listening' ||
    voiceState.status === 'attention' ||
    voiceState.status === 'endpointing' ||
    isFollowUp ||
    isInterrupted;
  const isThinking = voiceState.status === 'thinking';
  const isSpeaking = voiceState.status === 'speaking';
  const isError = voiceState.status === 'error';

  // Resolve the sentence currently being spoken. Streaming TTS publishes one
  // sentence at a time through `currentSpokenSentence`; if playback has not
  // started yet, fall back to the first sentence of the full answer so the
  // whole response is never revealed at once.
  const getActiveSpokenSentence = (): string => {
    if (currentSpokenSentence && currentSpokenSentence.trim().length > 0) {
      return currentSpokenSentence.trim();
    }
    if (isSpeaking && voiceState.responseText) {
      const firstSentence = voiceState.responseText.trim().split(/(?<=[.?!])\s+/)[0];
      return (firstSentence || voiceState.responseText).trim();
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

  // User transcript shown below the orb when listening/thinking.
  const liveTranscript = 'transcript' in voiceState ? voiceState.transcript : '';
  const userTranscript =
    (isListening || isThinking) && liveTranscript && liveTranscript !== 'Listening...'
      ? liveTranscript
      : '';

  // ── Transcript fade (Reanimated 4 UI-thread) ────────────────────────────
  const transcriptOpacity = useSharedValue(0);
  useEffect(() => {
    transcriptOpacity.value = withTiming(userTranscript ? 1 : 0, {
      duration: 220,
      easing: Easing.out(Easing.ease),
    });
  }, [userTranscript, transcriptOpacity]);

  const transcriptAnimStyle = useAnimatedStyle(() => ({
    opacity: transcriptOpacity.value,
  }));

  // The background glow follows the orb state without competing with its rings.
  const glowColor = isError
    ? DesignTokens.orb.error.glow
    : isSpeaking
      ? DesignTokens.orb.speaking.glow
      : isThinking
        ? DesignTokens.orb.thinking.glow
        : isListening
          ? DesignTokens.orb.listening.glow
          : DesignTokens.orb.idle.glow;

  const voicePrompt = isError
    ? 'Something went wrong. Tap the orb to try again.'
    : isSpeaking
      ? 'Speaking your answer…'
      : isThinking
        ? 'Thinking…'
        : isListening
          ? "I'm listening..."
          : "Say 'Hey Agent' or tap the orb to talk.";

  const screenBg = theme.background;
  const titleColor = theme.textPrimary;
  const subtitleColor = theme.textSecondary;

  return (
    <View style={[styles.root, { backgroundColor: screenBg }]}>
      {onBackToChat && (
        <TouchableOpacity
          onPress={() => {
            triggerHaptic('light');
            onBackToChat();
          }}
          style={[
            styles.backToChatButton,
            {
              backgroundColor: theme.glassTintElevated,
              borderColor: theme.glassBorderStrong,
              shadowColor: theme.shadowColor,
              overflow: 'hidden',
            },
          ]}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Back to chat"
          accessibilityHint="Return to the chat workspace"
        >
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: StyleSheet.hairlineWidth * 2,
              backgroundColor: theme.glassHighlight,
            }}
          />
          <AppIcon name="back" size={21} color={titleColor} strokeWidth={2.1} />
        </TouchableOpacity>
      )}

      <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
          <Defs>
            <RadialGradient id="voiceAmbient" cx="50%" cy="40%" r="62%">
              <Stop
                offset="0%"
                stopColor={theme.isDark ? glowColor : theme.accentPrimary}
                stopOpacity={theme.isDark ? 0.14 : 0.08}
              />
              <Stop
                offset="55%"
                stopColor={theme.isDark ? voicePalette.indigoGlow : theme.accentPrimary}
                stopOpacity={theme.isDark ? 0.05 : 0.03}
              />
              <Stop offset="100%" stopColor={screenBg} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="100" fill="url(#voiceAmbient)" />
        </Svg>
      </View>

      <View style={[styles.hero, { paddingBottom: spacing.xxl + spacing.lg }]}>
        <View style={styles.orbStage}>
          <VoiceWaveBackdrop
            isActive={isListening || isSpeaking || isThinking}
            isListening={isListening}
            isSpeaking={isSpeaking}
            isThinking={isThinking}
          />
          <InteractiveVoiceOrb status={voiceState.status} onPress={toggleMic} size={orbSize} />
        </View>

        <View style={styles.voiceIntro}>
          <Text
            style={[styles.voiceTitle, { color: titleColor }]}
            accessibilityRole="header"
          >
            Voice Assistant
          </Text>
          <Text
            style={[styles.voiceSubtitle, { color: subtitleColor }]}
            accessibilityLiveRegion="polite"
          >
            {voicePrompt}
          </Text>
        </View>

        <VoiceBarWaveform
          isListening={isListening}
          isSpeaking={isSpeaking}
          isThinking={isThinking}
        />

        {Boolean(userTranscript) && (
          <Animated.View style={[styles.transcriptWrap, transcriptAnimStyle]}>
            <Text
              style={[styles.transcriptText, { color: titleColor }]}
              numberOfLines={3}
              accessibilityLiveRegion="polite"
            >
              {userTranscript}
            </Text>
          </Animated.View>
        )}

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
                backgroundColor: theme.glassTintElevated,
                borderColor: theme.glassBorderStrong,
                shadowColor: theme.shadowColor,
                overflow: 'hidden',
              },
            ]}
          >
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: StyleSheet.hairlineWidth * 2,
                backgroundColor: theme.glassHighlight,
              }}
            />
            {Boolean(lastAssistantReply) && (
              <Text
                style={[styles.followUpReply, { color: theme.textPrimary }]}
                numberOfLines={3}
              >
                {lastAssistantReply}
              </Text>
            )}
            <View style={styles.followUpHintRow}>
              <View style={[styles.followUpDot, { backgroundColor: theme.accentPrimary }]} />
              <Text style={[styles.followUpHint, { color: theme.textSecondary }]}>
                Listening for your reply…
              </Text>
            </View>
          </View>
        )}

        {/* Device Toggle Card: appears after toggle actions with live switch */}
        <DeviceToggleCard />
      </View>

      {activeAction &&
        activeAction.action !== 'torch' &&
        (activeAction.state === 'CONFIRMATION_REQUIRED' ||
          activeAction.state === 'AWAITING_SELECTION' ||
          activeAction.state === 'AWAITING_PERMISSION' ||
          activeAction.state === 'EXECUTING' ||
          activeAction.state === 'HANDED_OFF' ||
          activeAction.state === 'FAILED') && (
        <View
          style={[
            styles.actionDock,
            { paddingBottom: insets.bottom > 0 ? insets.bottom + spacing.sm : spacing.md },
          ]}
        >
          <View style={styles.agentCardWrap}>
            <AgentActionCard
              action={activeAction}
              onConfirm={confirmAction}
              onCancel={dismissAction}
              onSelectCandidate={(candidate) => void selectCandidate(candidate)}
            />
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  backToChatButton: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.md,
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
    zIndex: 30,
  },

  voiceIntro: {
    alignItems: 'center',
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  voiceTitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xxl,
    fontWeight: FontWeights.semibold,
    lineHeight: LineHeights.xxl,
    textAlign: 'center',
    letterSpacing: LetterSpacings.snug,
  },
  voiceSubtitle: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.base,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.base,
    letterSpacing: LetterSpacings.normal,
    textAlign: 'center',
    marginTop: spacing.xs,
  },

  // Center hero
  hero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    zIndex: 20,
  },
  orbStage: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },

  // Live user transcript
  transcriptWrap: {
    alignItems: 'center',
    maxWidth: 420,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    width: '100%',
  },
  transcriptText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.md,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.md,
    letterSpacing: LetterSpacings.snug,
    textAlign: 'center',
  },

  // Follow-up context stays secondary to the orb.
  followUpCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginTop: spacing.md,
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
    marginBottom: spacing.sm,
  },
  followUpHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  followUpDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginRight: spacing.sm,
  },
  followUpHint: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.medium,
    letterSpacing: LetterSpacings.wide,
  },

  actionDock: {
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    zIndex: 10,
  },
  agentCardWrap: {
    width: '100%',
    maxWidth: 480,
  },
});
