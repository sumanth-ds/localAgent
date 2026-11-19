import React, { useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  StatusBar,
  TouchableOpacity,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import {
  useTheme,
  DesignTokens,
  spacing,
  borderRadius,
  FontFamily,
  FontSizes,
  FontWeights,
  LetterSpacings,
  LineHeights,
} from '../../../shared/theme';
import { AppIcon } from '../../../presentation/components/AppIcon';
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

const getGreeting = (): string => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
};

export const HomeScreen: React.FC<HomeScreenProps> = ({
  active = true,
  assistantInvocationKey = 0,
  assistantTranscript = '',
  onAssistantInvocationHandled,
  onTabChange,
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const {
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
  const isActive = isListening || isSpeaking || isThinking;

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

  // ── Transcript fade ──────────────────────────────────────────────────────
  const transcriptOpacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(transcriptOpacity, {
      toValue: userTranscript ? 1 : 0,
      duration: 240,
      useNativeDriver: true,
    }).start();
  }, [userTranscript, transcriptOpacity]);

  // ── Wave ribbon: fade and height travel together so idle screens keep no
  //    reserved empty band above the ask bar. ──────────────────────────────
  const waveOpacity = useRef(new Animated.Value(0)).current;
  const waveHeight = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const waveVisible = isListening || isSpeaking;
    Animated.parallel([
      Animated.timing(waveOpacity, {
        toValue: waveVisible ? 1 : 0,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.timing(waveHeight, {
        toValue: waveVisible ? spacing.xxl + spacing.md : 0,
        duration: 300,
        useNativeDriver: false,
      }),
    ]).start();
  }, [isListening, isSpeaking, waveOpacity, waveHeight]);

  // Ambient wash follows the assistant state, using the orb palette so the
  // glow and the orb always agree.
  const glowColor = isError
    ? DesignTokens.orb.error.glow
    : isSpeaking
    ? DesignTokens.orb.speaking.glow
    : isThinking
    ? DesignTokens.orb.thinking.glow
    : isListening
    ? DesignTokens.orb.listening.glow
    : DesignTokens.orb.idle.glow;

  const stateAccent = isError
    ? theme.accentDanger
    : isSpeaking
    ? theme.accentSecondary
    : isThinking
    ? theme.accentWarning
    : theme.accentPrimary;

  // Siri-style single prompt line above the orb.
  const headline = isError
    ? 'Something went wrong'
    : isSpeaking
    ? "Here's your answer"
    : isThinking
    ? 'One moment…'
    : isFollowUp
    ? 'Anything else?'
    : isListening
    ? "I'm listening"
    : 'What can I help with?';

  // The bottom bar is the one place that tells the user what a tap will do.
  const askLabel = isError
    ? 'Tap to try again'
    : isSpeaking
    ? 'Speaking — tap to interrupt'
    : isThinking
    ? 'Thinking — tap to interrupt'
    : isFollowUp
    ? 'Reply, or tap to stop'
    : isListening
    ? 'Listening — tap to stop'
    : 'Ask anything';

  const askIcon = isError ? 'refresh' : isActive ? 'stop' : 'mic';

  const askAccessibilityLabel = isError
    ? 'Retry voice conversation'
    : isSpeaking || isThinking
    ? 'Interrupt assistant'
    : isListening
    ? 'Stop listening'
    : 'Start voice conversation';

  const handleAskPress = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    void toggleMic();
  };

  const handleNavigate = (tab: 'chat' | 'settings') => {
    void Haptics.selectionAsync().catch(() => undefined);
    onTabChange?.(tab);
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={theme.isDark ? 'light-content' : 'dark-content'} />

      {/* ── Ambient radial wash behind the whole composition ──────── */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
          <Defs>
            <RadialGradient id="voiceAmbientTop" cx="50%" cy="32%" r="64%">
              <Stop offset="0%" stopColor={glowColor} stopOpacity={theme.isDark ? 0.34 : 0.22} />
              <Stop offset="52%" stopColor={glowColor} stopOpacity={theme.isDark ? 0.1 : 0.06} />
              <Stop offset="100%" stopColor={theme.background} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="voiceAmbientBottom" cx="50%" cy="90%" r="58%">
              <Stop
                offset="0%"
                stopColor={theme.accentPrimary}
                stopOpacity={theme.isDark ? 0.14 : 0.07}
              />
              <Stop offset="100%" stopColor={theme.background} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="100" fill="url(#voiceAmbientTop)" />
          <Rect x="0" y="0" width="100" height="100" fill="url(#voiceAmbientBottom)" />
        </Svg>
      </View>

      {/* ── Greeting / live state ─────────────────────────────────── */}
      <View style={styles.header}>
        <Text style={[styles.greeting, { color: theme.textMuted }]}>{getGreeting()}</Text>
        <Text
          style={[styles.headline, { color: theme.textPrimary }]}
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
        >
          {headline}
        </Text>
        {!isActive && !isError && (
          <Text style={[styles.subline, { color: theme.textSecondary }]}>
            Ask anything — everything runs on this device.
          </Text>
        )}
      </View>

      {/* ── Hero: orb, live transcript, spoken answer ─────────────── */}
      <View style={styles.hero}>
        <InteractiveVoiceOrb status={voiceState.status} onPress={toggleMic} size={148} />

        <Animated.View style={[styles.transcriptWrap, { opacity: transcriptOpacity }]}>
          {Boolean(userTranscript) && (
            <Text
              style={[styles.transcriptText, { color: theme.textPrimary }]}
              numberOfLines={3}
            >
              {userTranscript}
            </Text>
          )}
        </Animated.View>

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
                backgroundColor: theme.card,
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

      {/* ── Bottom: ribbon, shortcuts, single ask bar ─────────────── */}
      <View
        style={[
          styles.bottomBar,
          { paddingBottom: insets.bottom > 0 ? insets.bottom + spacing.sm : spacing.lg },
        ]}
      >
        {/* AgentActionCard as bottom overlay when confirmation needed */}
        {activeAction && activeAction.state === 'CONFIRMATION_REQUIRED' && (
          <View style={styles.agentCardWrap}>
            <AgentActionCard
              action={activeAction}
              onConfirm={confirmAction}
              onCancel={dismissAction}
            />
          </View>
        )}

        {/* Height and opacity must stay on separate animated nodes: `height` is a
            layout prop and can only use the JS driver, while `opacity` runs on
            the native driver. React Native promotes every value attached to one
            Animated.View into the native graph, so combining both drivers on the
            same node throws and tears down the screen. */}
        <Animated.View style={[styles.waveWrap, { height: waveHeight }]} pointerEvents="none">
          <Animated.View style={[styles.waveWrapInner, { opacity: waveOpacity }]}>
            <SiriAudioWaveRibbon status={voiceState.status} />
          </Animated.View>
        </Animated.View>

        {!isActive && !isError && onTabChange && (
          <View style={styles.quickRow}>
            <TouchableOpacity
              style={[
                styles.quickChip,
                { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
              ]}
              activeOpacity={0.85}
              onPress={() => handleNavigate('chat')}
              accessibilityRole="button"
              accessibilityLabel="Type a message instead"
            >
              <AppIcon name="chat" size={FontSizes.sm} color={theme.textSecondary} />
              <Text style={[styles.quickChipText, { color: theme.textSecondary }]}>
                Type instead
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.quickChip,
                { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
              ]}
              activeOpacity={0.85}
              onPress={() => handleNavigate('settings')}
              accessibilityRole="button"
              accessibilityLabel="Open voice settings"
            >
              <AppIcon name="sliders" size={FontSizes.sm} color={theme.textSecondary} />
              <Text style={[styles.quickChipText, { color: theme.textSecondary }]}>Settings</Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.askBar,
            {
              backgroundColor: theme.card,
              borderColor: isActive || isError ? stateAccent : theme.border,
              shadowColor: theme.shadowColor,
            },
          ]}
          activeOpacity={0.88}
          onPress={handleAskPress}
          accessibilityRole="button"
          accessibilityLabel={askAccessibilityLabel}
        >
          <View
            style={[
              styles.askIconWrap,
              { backgroundColor: isActive || isError ? stateAccent : theme.activeTabBg },
            ]}
          >
            <AppIcon
              name={askIcon}
              size={FontSizes.lg}
              color={isActive || isError ? theme.primaryActionText : theme.accentPrimary}
            />
          </View>

          <Text
            style={[
              styles.askText,
              { color: isActive || isError ? theme.textPrimary : theme.textSecondary },
            ]}
            numberOfLines={1}
          >
            {askLabel}
          </Text>

          <AppIcon
            name="sparkles"
            size={FontSizes.lg}
            color={isActive || isError ? stateAccent : theme.textMuted}
          />
        </TouchableOpacity>

        <View style={styles.footnoteRow}>
          <AppIcon name="shield" size={FontSizes.xs} color={theme.textMuted} />
          <Text style={[styles.footnote, { color: theme.textMuted }]}>
            On-device · private by design
          </Text>
        </View>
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

  // Greeting / headline
  header: {
    alignItems: 'center',
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    zIndex: 10,
  },
  greeting: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.xs,
    letterSpacing: LetterSpacings.wider,
    textTransform: 'uppercase',
    marginBottom: spacing.sm,
  },
  headline: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.display,
    fontWeight: FontWeights.bold,
    lineHeight: LineHeights.display,
    letterSpacing: LetterSpacings.tight,
    textAlign: 'center',
  },
  subline: {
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
    paddingHorizontal: spacing.lg,
    zIndex: 20,
  },

  // Live user transcript
  transcriptWrap: {
    marginTop: spacing.sm,
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    width: '100%',
  },
  transcriptText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xl,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.xl,
    letterSpacing: LetterSpacings.snug,
    textAlign: 'center',
  },

  // Follow-up answer card
  followUpCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + spacing.xs,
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

  // Bottom composition
  bottomBar: {
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    zIndex: 10,
  },
  agentCardWrap: {
    width: '100%',
    marginBottom: spacing.md,
  },

  // Wave ribbon sits directly above the ask bar while the assistant is live
  waveWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    overflow: 'hidden',
    marginBottom: spacing.xs,
  },

  // Opacity lives on its own node so it can use the native driver while the
  // parent wrapper animates layout height on the JS driver.
  waveWrapInner: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },

  // Idle shortcuts
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  quickChipText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.medium,
    lineHeight: LineHeights.sm,
    letterSpacing: LetterSpacings.normal,
  },

  // Single, Siri-style ask bar
  askBar: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    maxWidth: 420,
    minHeight: 56,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    elevation: 3,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
  },
  askIconWrap: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm + spacing.xs,
  },
  askText: {
    flex: 1,
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.md,
    fontWeight: FontWeights.medium,
    lineHeight: LineHeights.md,
    letterSpacing: LetterSpacings.normal,
    marginRight: spacing.sm,
  },

  // Privacy footnote
  footnoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    marginTop: spacing.md,
  },
  footnote: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.xs,
    fontWeight: FontWeights.regular,
    lineHeight: LineHeights.xs,
    letterSpacing: LetterSpacings.normal,
  },
});
