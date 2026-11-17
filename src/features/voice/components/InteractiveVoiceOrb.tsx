import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme, VoiceTypography } from '../../../shared/theme';
import { VoiceOrb } from '../../../presentation/components/VoiceOrb';
import { Logger } from '../../../engine/diagnostics/Logger';
import type { ConversationStatus } from '../../../types/voice';
import type { VoiceState } from '../../../types/voiceSessionState';

export interface InteractiveVoiceOrbProps {
  status: ConversationStatus | VoiceState['status'];
  onPress: () => void;
  size?: number;
}

export const InteractiveVoiceOrb: React.FC<InteractiveVoiceOrbProps> = ({
  status,
  onPress,
  size = 118,
}) => {
  const theme = useTheme();
  const normalizedStatus = String(status || '').toLowerCase();

  const isAttention = normalizedStatus === 'attention';
  const isEndpointing = normalizedStatus === 'endpointing';
  const isFollowUp = normalizedStatus === 'follow_up';
  const isInterrupted = normalizedStatus === 'interrupted';
  const isListening =
    normalizedStatus === 'listening' || isAttention || isEndpointing || isFollowUp || isInterrupted;
  const isThinking = normalizedStatus === 'thinking';
  const isSpeaking = normalizedStatus === 'speaking';
  const isError = normalizedStatus === 'error';
  const isActive = isListening || isSpeaking || isThinking;

  const statusColor = isSpeaking
    ? theme.accentSecondary
    : isThinking
    ? theme.accentWarning
    : isListening
    ? theme.accentPrimary
    : theme.textMuted;

  const statusLabel = isSpeaking
    ? 'Speaking'
    : isThinking
    ? 'Thinking…'
    : isEndpointing
    ? 'Got it…'
    : isFollowUp || isInterrupted
    ? 'Listening…'
    : isListening
    ? 'Listening…'
    : isError
    ? 'Tap to retry'
    : 'Tap orb to talk';

  const accessibilityLabel = isSpeaking || isThinking
    ? 'Tap to interrupt'
    : isFollowUp || isInterrupted
    ? 'Keep listening'
    : isListening
    ? 'Stop listening'
    : isError
    ? 'Tap to retry'
    : 'Start voice conversation';

  // --- Inner aura pulse (1200ms) ---
  const auraOpacity = useRef(new Animated.Value(0.1)).current;
  // --- Outer aura pulse (2000ms) ---
  const outerAuraOpacity = useRef(new Animated.Value(0.05)).current;
  // --- Status dot pulse (800ms) ---
  const dotOpacity = useRef(new Animated.Value(0.4)).current;
  // --- Three thinking dots ---
  const dot1 = useRef(new Animated.Value(0.3)).current;
  const dot2 = useRef(new Animated.Value(0.3)).current;
  const dot3 = useRef(new Animated.Value(0.3)).current;

  // Inner aura animation
  useEffect(() => {
    if (isListening || isSpeaking) {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(auraOpacity, { toValue: 0.3, duration: 1200, useNativeDriver: true }),
          Animated.timing(auraOpacity, { toValue: 0.1, duration: 1200, useNativeDriver: true }),
        ])
      );
      anim.start();
      return () => anim.stop();
    } else {
      auraOpacity.setValue(0.05);
    }
  }, [isListening, isSpeaking]);

  // Outer aura animation
  useEffect(() => {
    if (isListening || isSpeaking) {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(outerAuraOpacity, { toValue: 0.12, duration: 2000, useNativeDriver: true }),
          Animated.timing(outerAuraOpacity, { toValue: 0.03, duration: 2000, useNativeDriver: true }),
        ])
      );
      anim.start();
      return () => anim.stop();
    } else {
      outerAuraOpacity.setValue(0.03);
    }
  }, [isListening, isSpeaking]);

  // Status dot pulse
  useEffect(() => {
    if (isActive) {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(dotOpacity, { toValue: 1.0, duration: 800, useNativeDriver: true }),
          Animated.timing(dotOpacity, { toValue: 0.4, duration: 800, useNativeDriver: true }),
        ])
      );
      anim.start();
      return () => anim.stop();
    } else {
      dotOpacity.setValue(1.0);
    }
  }, [isActive]);

  // Thinking dots staggered pulse
  useEffect(() => {
    if (isThinking) {
      const makePulse = (val: Animated.Value, delay: number) =>
        Animated.loop(
          Animated.sequence([
            Animated.delay(delay),
            Animated.timing(val, { toValue: 1.0, duration: 400, useNativeDriver: true }),
            Animated.timing(val, { toValue: 0.3, duration: 400, useNativeDriver: true }),
          ])
        );
      const a1 = makePulse(dot1, 0);
      const a2 = makePulse(dot2, 150);
      const a3 = makePulse(dot3, 300);
      a1.start(); a2.start(); a3.start();
      return () => { a1.stop(); a2.stop(); a3.stop(); };
    } else {
      dot1.setValue(0.3);
      dot2.setValue(0.3);
      dot3.setValue(0.3);
    }
  }, [isThinking]);

  const handlePress = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (e) {
      Logger.debug('InteractiveVoiceOrb', 'Haptics impact failed', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
    onPress();
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.orbTouchable}
        onPress={handlePress}
        activeOpacity={0.9}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        {/* Outer Aura Ring — 200px, very transparent, slow 2000ms pulse */}
        <Animated.View
          style={[
            styles.outerAura,
            {
              backgroundColor: statusColor,
              opacity: outerAuraOpacity,
            },
          ]}
        />

        {/* Inner Ambient Halo Aura — 160px, 1200ms pulse */}
        <Animated.View
          style={[
            styles.ambientAura,
            {
              backgroundColor: statusColor,
              opacity: auraOpacity,
            },
          ]}
        />

        <VoiceOrb status={status} wakeWordEnabled={false} size={size} isStatic={false} />
      </TouchableOpacity>

      {/* Status Pill — Siri-style frosted glass with theme tokens */}
      <View
        style={[
          styles.statusPill,
          {
            backgroundColor: theme.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)',
            borderColor: theme.border,
          },
        ]}
      >
        <Animated.View
          style={[
            styles.statusDot,
            { backgroundColor: statusColor, opacity: dotOpacity },
          ]}
        />
        <Text style={[styles.statusLabelText, { color: theme.textPrimary }]}>{statusLabel}</Text>
        {isThinking && (
          <View style={styles.thinkingDots}>
            {[dot1, dot2, dot3].map((val, i) => (
              <Animated.View
                key={i}
                style={[styles.thinkingDot, { backgroundColor: theme.accentWarning, opacity: val }]}
              />
            ))}
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    // marginTop removed per spec
  },
  orbTouchable: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  outerAura: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
  },
  ambientAura: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderColor: 'rgba(255,255,255,0.12)',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  statusLabelText: {
    ...VoiceTypography.statusLabel,
    fontSize: 14,
    letterSpacing: 0.3,
  },
  thinkingDots: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
    gap: 4,
  },
  thinkingDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
});
