import React, { useRef, useEffect, useState } from 'react';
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
import { useVoiceAssistant, type UseVoiceAssistantOptions } from '../hooks/useVoiceAssistant';
import { useVoiceActionHandler } from '../hooks/useVoiceActionHandler';

export interface HomeScreenProps extends UseVoiceAssistantOptions {
  onTabChange?: (tab: 'chat' | 'voice' | 'settings') => void;
}

/** Returns "Good morning", "Good afternoon", or "Good evening" based on current hour */
function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Returns HH:MM formatted current time (12h, no seconds) */
function getFormattedTime(): string {
  const now = new Date();
  let hours = now.getHours();
  const minutes = now.getMinutes().toString().padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${hours}:${minutes} ${ampm}`;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  active = true,
  assistantInvocationKey = 0,
  assistantTranscript = '',
  onAssistantInvocationHandled,
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  // Live time ticker
  const [currentTime, setCurrentTime] = useState(getFormattedTime());
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(getFormattedTime()), 10_000);
    return () => clearInterval(timer);
  }, []);

  const {
    controller,
    voiceState,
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

  // Derive state flags
  const isListening = voiceState.status === 'listening';
  const isThinking = voiceState.status === 'thinking';
  const isSpeaking = voiceState.status === 'speaking';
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

  // User transcript shown above orb when listening/thinking
  const userTranscript =
    (isListening || isThinking) && voiceState.transcript && voiceState.transcript !== 'Listening...'
      ? voiceState.transcript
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

      {/* ── Top: Greeting pill ──────────────────────────────────── */}
      <View style={[styles.topBar, { paddingTop: insets.top > 0 ? insets.top + 8 : 20 }]}>
        <View
          style={[
            styles.greetingPill,
            {
              backgroundColor: theme.isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)',
              borderColor: theme.border,
            },
          ]}
        >
          <Text style={[styles.greetingTime, { color: theme.textPrimary }]}>{currentTime}</Text>
          <View style={[styles.greetingDivider, { backgroundColor: theme.border }]} />
          <Text style={[styles.greetingText, { color: theme.textSecondary }]}>
            {getGreeting()}, Kyvanta
          </Text>
        </View>
      </View>

      {/* ── Center region: transcript pill + orb + pulse ────────── */}
      <View style={styles.centerRegion}>

        {/* User transcript pill — fades in above the orb while listening */}
        <Animated.View style={[styles.transcriptPillWrap, { opacity: transcriptOpacity }]}>
          <View
            style={[
              styles.transcriptPill,
              {
                backgroundColor: theme.isDark ? 'rgba(30, 41, 59, 0.75)' : 'rgba(255, 255, 255, 0.9)',
                borderColor: theme.border,
                shadowColor: theme.shadowColor,
              },
            ]}
          >
            <Text style={[styles.transcriptPillText, { color: theme.textPrimary }]} numberOfLines={2}>
              {userTranscript}
            </Text>
          </View>
        </Animated.View>

        {/* Pulsing aura ring behind orb */}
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
            size={148}
          />
        </View>

        {/* Wave ribbon — always rendered, opacity-driven */}
        <Animated.View style={[styles.waveRibbonWrap, { opacity: waveOpacity }]}>
          <SiriAudioWaveRibbon status={voiceState.status} />
        </Animated.View>
      </View>

      {/* ── TTS card — absolute overlay, center of screen ───────── */}
      {isSpeaking && (
        <View style={styles.ttsCardOverlay}>
          <HighlightedTTSCard
            sentence={activeSpokenSentence}
            isVisible={isSpeaking && Boolean(activeSpokenSentence)}
          />
        </View>
      )}

      {/* ── Bottom action bar ────────────────────────────────────── */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom > 0 ? insets.bottom + 8 : 24 }]}>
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
          {isListening || isSpeaking ? 'tap orb to stop' : 'tap orb to speak'}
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

  // Top greeting
  topBar: {
    alignItems: 'center',
    paddingHorizontal: 24,
    zIndex: 10,
  },
  greetingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
    gap: 10,
  },
  greetingTime: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.semibold,
    letterSpacing: 0.4,
  },
  greetingDivider: {
    width: 1,
    height: 12,
  },
  greetingText: {
    fontFamily: FontFamily.sans,
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.regular,
    letterSpacing: 0.1,
  },

  // Center region
  centerRegion: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Transcript pill above orb
  transcriptPillWrap: {
    position: 'absolute',
    top: '10%',
    left: 32,
    right: 32,
    alignItems: 'center',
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

  // Orb + pulse layers
  orbRegion: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 220,
    height: 220,
  },
  pulseRing: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
  },
  staticGlow: {
    position: 'absolute',
    width: 170,
    height: 170,
    borderRadius: 85,
    opacity: 0.07,
  },

  // Wave ribbon
  waveRibbonWrap: {
    position: 'absolute',
    bottom: -50,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // TTS frosted card overlay — vertically centered on screen
  ttsCardOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 120,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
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
