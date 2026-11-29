// src/components/FloatingMicUI.tsx
// In-app mirror of the floating bubble — shown when the user is INSIDE the Kyvanta app.
// Reflects the same DictationState as the native overlay, animated via design tokens.

import React, { useEffect, useRef } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { useDictation } from '../hooks/useDictation';
import {
  borderRadius,
  DesignTokens,
  FontSizes,
  spacing,
  type AppTheme,
} from '../shared/theme/tokens';
import { useTheme } from '../shared/theme/useTheme';
import type { DictationState } from '../types/dictation';

// ─── Animated mic button ──────────────────────────────────────────────────────

interface FloatingMicUIProps {
  /** Optionally override the hook-driven state for storybook/testing. */
  stateOverride?: DictationState;
}

export const FloatingMicUI: React.FC<FloatingMicUIProps> = ({
  stateOverride,
}) => {
  const theme = useTheme();
  const {
    state: hookState,
    provisional,
    isActive,
    startDictation,
    stopDictation,
  } = useDictation();

  const state = stateOverride ?? hookState;

  // Animation values
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const pulseAnim = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    // Stop any running animation
    pulseAnim.current?.stop();

    switch (state) {
      case 'RECORDING':
        pulseAnim.current = Animated.loop(
          Animated.sequence([
            Animated.timing(scale, {
              toValue: 1.2,
              duration: 500,
              useNativeDriver: true,
            }),
            Animated.timing(scale, {
              toValue: 1,
              duration: 500,
              useNativeDriver: true,
            }),
          ]),
        );
        pulseAnim.current.start();
        break;

      case 'PROCESSING':
        pulseAnim.current = Animated.loop(
          Animated.sequence([
            Animated.timing(opacity, {
              toValue: 0.4,
              duration: 400,
              useNativeDriver: true,
            }),
            Animated.timing(opacity, {
              toValue: 1,
              duration: 400,
              useNativeDriver: true,
            }),
          ]),
        );
        pulseAnim.current.start();
        break;

      case 'ERROR':
        // Shake
        Animated.sequence([
          Animated.timing(scale, { toValue: 0.9, duration: 80, useNativeDriver: true }),
          Animated.timing(scale, { toValue: 1.1, duration: 80, useNativeDriver: true }),
          Animated.timing(scale, { toValue: 0.9, duration: 80, useNativeDriver: true }),
          Animated.timing(scale, { toValue: 1, duration: 80, useNativeDriver: true }),
        ]).start();
        break;

      default:
        // Reset
        Animated.parallel([
          Animated.timing(scale, { toValue: 1, duration: 200, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
        ]).start();
    }

    return () => {
      pulseAnim.current?.stop();
    };
  }, [state, scale, opacity]);

  const handlePress = async () => {
    if (!isActive) {
      await startDictation();
    } else {
      await stopDictation();
    }
  };

  const micIcon = getMicIcon(state);
  const bubbleColor = getBubbleColor(state, theme);

  return (
    <View style={styles.container}>
      <Animated.View
        style={[
          styles.bubble,
          {
            backgroundColor: bubbleColor,
            shadowColor: theme.shadowColor,
            transform: [{ scale }],
            opacity,
          },
        ]}
      >
        <TouchableOpacity
          onPress={handlePress}
          activeOpacity={0.8}
          disabled={state === 'STARTING' || state === 'FINALIZING' || state === 'COMMITTING'}
          accessibilityLabel={isActive ? 'Stop dictation' : 'Start dictation'}
          accessibilityRole="button"
          style={styles.touchTarget}
        >
          <Text style={styles.icon}>{micIcon}</Text>
        </TouchableOpacity>
      </Animated.View>

      {/* Provisional text preview */}
      {provisional.length > 0 && (
        <View
          style={[
            styles.provisionalBadge,
            { backgroundColor: theme.glassOverlay },
          ]}
        >
          <Text
            style={[styles.provisionalText, { color: theme.textSecondary }]}
            numberOfLines={2}
          >
            {provisional}
          </Text>
        </View>
      )}
    </View>
  );
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getMicIcon(state: DictationState): string {
  switch (state) {
    case 'IDLE':       return '🎤';
    case 'STARTING':   return '⏳';
    case 'RECORDING':  return '🔴';
    case 'PROCESSING': return '💬';
    case 'FINALIZING':
    case 'COMMITTING': return '⏹️';
    case 'COMPLETED':  return '✅';
    case 'ERROR':      return '❌';
  }
}

function getBubbleColor(state: DictationState, theme: AppTheme): string {
  switch (state) {
    case 'IDLE':       return theme.surfaceElevated;
    case 'STARTING':   return DesignTokens.orb.palette.navyDeep;
    case 'RECORDING':  return theme.accentDanger;
    case 'PROCESSING': return theme.accentPrimary;
    case 'FINALIZING':
    case 'COMMITTING': return DesignTokens.orb.palette.blueDeep;
    case 'COMPLETED':  return theme.accentSecondary;
    case 'ERROR':      return theme.accentDanger;
  }
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  bubble: {
    width: 64,
    height: 64,
    borderRadius: borderRadius.full,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  touchTarget: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: borderRadius.full,
  },
  icon: {
    fontSize: FontSizes.display,
  },
  provisionalBadge: {
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    maxWidth: 240,
  },
  provisionalText: {
    fontSize: FontSizes.xs,
    fontStyle: 'italic',
    textAlign: 'center',
  },
});
