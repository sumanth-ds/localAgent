import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  useTheme,
  VoiceTypography,
  LetterSpacings,
  spacing,
} from '../../../shared/theme';
import { VoiceOrb } from '../../../presentation/components/VoiceOrb';
import { Logger } from '../../../engine/diagnostics/Logger';
import type { ConversationStatus } from '../../../types/voice';
import type { VoiceState } from '../../../types/voiceSessionState';

export interface InteractiveVoiceOrbProps {
  status: ConversationStatus | VoiceState['status'];
  onPress: () => void;
  size?: number;
}

/**
 * Tappable assistant orb.
 *
 * Deliberately chrome-free: the orb is the only affordance and the status line
 * below it appears only while the assistant is actually working. Idle guidance
 * belongs to the screen composition (greeting + input bar), never duplicated
 * here as a second "tap the orb" pill.
 */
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

  const statusColor = isError
    ? theme.accentDanger
    : isSpeaking
    ? theme.accentSecondary
    : isThinking
    ? theme.accentWarning
    : theme.accentPrimary;

  // Only active states get a label. When idle the screen greeting carries the
  // prompt, so the orb stays visually quiet.
  const statusLabel = isSpeaking
    ? 'Speaking'
    : isThinking
    ? 'Thinking'
    : isEndpointing
    ? 'Got it'
    : isFollowUp || isInterrupted
    ? 'Still listening'
    : isListening
    ? 'Listening'
    : isError
    ? 'Tap to try again'
    : '';

  const accessibilityLabel = isSpeaking || isThinking
    ? 'Tap to interrupt'
    : isFollowUp || isInterrupted
    ? 'Keep listening'
    : isListening
    ? 'Stop listening'
    : isError
    ? 'Tap to retry'
    : 'Start voice conversation';

  // Auras scale with the orb so the composition stays balanced at any size.
  const outerAuraSize = Math.round(size * 1.9);
  const innerAuraSize = Math.round(size * 1.5);

  // --- Inner aura pulse (1200ms) ---
  const auraOpacity = useRef(new Animated.Value(0.08)).current;
  // --- Outer aura pulse (2000ms) ---
  const outerAuraOpacity = useRef(new Animated.Value(0.03)).current;
  // --- Status dot pulse (800ms) ---
  const dotOpacity = useRef(new Animated.Value(0.4)).current;
  // --- Three thinking dots ---
  const dot1 = useRef(new Animated.Value(0.3)).current;
  const dot2 = useRef(new Animated.Value(0.3)).current;
  const dot3 = useRef(new Animated.Value(0.3)).current;

  // Inner aura animation
  useEffect(() => {
    if (isListening || isSpeaking || isThinking) {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(auraOpacity, { toValue: 0.28, duration: 1200, useNativeDriver: true }),
          Animated.timing(auraOpacity, { toValue: 0.08, duration: 1200, useNativeDriver: true }),
        ])
      );
      anim.start();
      return () => anim.stop();
    } else {
      auraOpacity.setValue(0.05);
    }
  }, [isListening, isSpeaking, isThinking, auraOpacity]);

  // Outer aura animation
  useEffect(() => {
    if (isListening || isSpeaking || isThinking) {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(outerAuraOpacity, { toValue: 0.11, duration: 2000, useNativeDriver: true }),
          Animated.timing(outerAuraOpacity, { toValue: 0.03, duration: 2000, useNativeDriver: true }),
        ])
      );
      anim.start();
      return () => anim.stop();
    } else {
      outerAuraOpacity.setValue(0.03);
    }
  }, [isListening, isSpeaking, isThinking, outerAuraOpacity]);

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
  }, [isActive, dotOpacity]);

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
  }, [isThinking, dot1, dot2, dot3]);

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
        activeOpacity={0.92}
        hitSlop={{ top: spacing.md, bottom: spacing.md, left: spacing.md, right: spacing.md }}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        {/* Outer ambient ring — wide, very transparent, slow breath */}
        <Animated.View
          style={[
            styles.outerAura,
            {
              width: outerAuraSize,
              height: outerAuraSize,
              borderRadius: outerAuraSize / 2,
              backgroundColor: statusColor,
              opacity: outerAuraOpacity,
            },
          ]}
        />

        {/* Inner halo — tighter, brighter, follows the active state */}
        <Animated.View
          style={[
            styles.ambientAura,
            {
              width: innerAuraSize,
              height: innerAuraSize,
              borderRadius: innerAuraSize / 2,
              backgroundColor: statusColor,
              opacity: auraOpacity,
            },
          ]}
        />

        <VoiceOrb status={status} wakeWordEnabled={false} size={size} isStatic={false} />
      </TouchableOpacity>

      {/* Status line — the single piece of state feedback under the orb */}
      {Boolean(statusLabel) && (
        <View
          style={styles.statusRow}
          accessibilityLiveRegion="polite"
          accessibilityLabel={statusLabel}
        >
          <Animated.View
            style={[styles.statusDot, { backgroundColor: statusColor, opacity: dotOpacity }]}
          />
          <Text style={[styles.statusText, { color: theme.textSecondary }]}>{statusLabel}</Text>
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
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbTouchable: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  outerAura: {
    position: 'absolute',
  },
  ambientAura: {
    position: 'absolute',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginRight: spacing.sm,
  },
  statusText: {
    ...VoiceTypography.statusLabel,
    letterSpacing: LetterSpacings.wide,
  },
  thinkingDots: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: spacing.sm,
    gap: spacing.xs,
  },
  thinkingDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
});
