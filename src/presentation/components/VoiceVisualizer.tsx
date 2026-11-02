import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Easing } from 'react-native';
import Svg, { Defs, RadialGradient, Stop, Circle } from 'react-native-svg';
import { useTheme } from '../../constants/DesignTokens';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';

export type VoiceVisualizerState =
  | 'idle'
  | 'wakeDetected'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'interrupted'
  | 'error';

interface VoiceVisualizerProps {
  state: VoiceVisualizerState;
  audioLevel?: number;
  wakeWordEnabled?: boolean;
}

const WAVE_BAR_FACTORS = [0.55, 0.9, 1.35, 1.7, 1.25, 0.85, 0.5];

export const VoiceVisualizer: React.FC<VoiceVisualizerProps> = ({
  state,
  audioLevel: propAudioLevel,
  wakeWordEnabled = true,
}) => {
  const theme = useTheme();
  const storeRms = useAudioVisualizerStore((s) => s.rmsLevel);
  const audioLevel = propAudioLevel !== undefined ? propAudioLevel : storeRms;

  // ─── Animation Values ──────────────────────────────────────────────────────
  const breathAnim = useRef(new Animated.Value(1)).current;
  const rippleScale = useRef(new Animated.Value(1)).current;
  const rippleOpacity = useRef(new Animated.Value(0)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const audioScale = useRef(new Animated.Value(1)).current;
  const speakingPulse = useRef(new Animated.Value(1)).current;

  // Vertical wave bar animated values
  const barAnims = useRef(WAVE_BAR_FACTORS.map(() => new Animated.Value(12))).current;

  // ─── 1. Idle Breathing Animation (Calm, 2000ms loop) ──────────────────────
  useEffect(() => {
    let idleLoop: Animated.CompositeAnimation | null = null;
    if (state === 'idle') {
      breathAnim.setValue(1);
      idleLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(breathAnim, {
            toValue: wakeWordEnabled ? 1.05 : 1.02,
            duration: 1800,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(breathAnim, {
            toValue: 1,
            duration: 1800,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      );
      idleLoop.start();
    }
    return () => {
      idleLoop?.stop();
    };
  }, [state, wakeWordEnabled, breathAnim]);

  // ─── 2. Wake Detected Animation (400–600ms ripple sequence) ────────────────
  useEffect(() => {
    if (state === 'wakeDetected') {
      rippleScale.setValue(1);
      rippleOpacity.setValue(0.9);

      Animated.parallel([
        Animated.spring(breathAnim, {
          toValue: 1.18,
          friction: 4,
          tension: 80,
          useNativeDriver: true,
        }),
        Animated.timing(rippleScale, {
          toValue: 1.55,
          duration: 500,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(rippleOpacity, {
          toValue: 0,
          duration: 500,
          useNativeDriver: true,
        }),
      ]).start(() => {
        Animated.spring(breathAnim, {
          toValue: 1.0,
          friction: 5,
          useNativeDriver: true,
        }).start();
      });
    }
  }, [state, breathAnim, rippleScale, rippleOpacity]);

  useEffect(() => {
    if (state !== 'interrupted') return;
    rippleScale.setValue(1);
    rippleOpacity.setValue(0.8);
    Animated.parallel([
      Animated.timing(rippleScale, { toValue: 1.45, duration: 220, useNativeDriver: true }),
      Animated.timing(rippleOpacity, { toValue: 0, duration: 320, useNativeDriver: true }),
    ]).start();
  }, [state, rippleScale, rippleOpacity]);

  // ─── 3. Listening State: Audio Reactive Spring & Waveform ──────────────────
  useEffect(() => {
    if (state === 'listening') {
      const clampedLevel = Math.max(0.04, Math.min(1.0, audioLevel));

      // Central orb scales dynamically with voice amplitude
      Animated.spring(audioScale, {
        toValue: 1.0 + clampedLevel * 0.38,
        friction: 6,
        tension: 140,
        useNativeDriver: true,
      }).start();

      // Waveform bars dynamic reactive heights
      barAnims.forEach((anim, i) => {
        const factor = WAVE_BAR_FACTORS[i];
        const targetHeight = Math.max(10, Math.min(60, 10 + clampedLevel * factor * 50));
        Animated.spring(anim, {
          toValue: targetHeight,
          friction: 7,
          tension: 160,
          useNativeDriver: false, // height layout property
        }).start();
      });
    } else {
      audioScale.setValue(1);
      barAnims.forEach((anim) => anim.setValue(10));
    }
  }, [state, audioLevel, audioScale, barAnims]);

  // ─── 4. Processing / Thinking State (Orbital 360 loop) ──────────────────────
  useEffect(() => {
    let spinLoop: Animated.CompositeAnimation | null = null;
    if (state === 'processing') {
      rotateAnim.setValue(0);
      spinLoop = Animated.loop(
        Animated.timing(rotateAnim, {
          toValue: 1,
          duration: 1600,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      );
      spinLoop.start();
    }
    return () => {
      spinLoop?.stop();
    };
  }, [state, rotateAnim]);

  // ─── 5. Speaking State (Acoustic rhythmic pulses) ───────────────────────────
  useEffect(() => {
    let speakLoop: Animated.CompositeAnimation | null = null;
    if (state === 'speaking') {
      speakLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(speakingPulse, {
            toValue: 1.2,
            duration: 350,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(speakingPulse, {
            toValue: 0.96,
            duration: 350,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
        ])
      );
      speakLoop.start();
    }
    return () => {
      speakLoop?.stop();
    };
  }, [state, speakingPulse]);

  // ─── Color Palette for Distinct States ────────────────────────────────────
  const getStateColors = () => {
    switch (state) {
      case 'wakeDetected':
        return {
          core: theme.accentSecondary,
          glow: 'rgba(16, 185, 129, 0.45)',
          outer: 'rgba(16, 185, 129, 0.25)',
        };
      case 'listening':
        return {
          core: '#06B6D4', // Vibrant Cyan
          glow: 'rgba(6, 182, 212, 0.4)',
          outer: 'rgba(6, 182, 212, 0.2)',
        };
      case 'processing':
        return {
          core: '#8B5CF6', // Purple/Violet
          glow: 'rgba(139, 92, 246, 0.45)',
          outer: 'rgba(139, 92, 246, 0.25)',
        };
      case 'speaking':
        return {
          core: theme.accentPrimary, // Indigo
          glow: 'rgba(99, 102, 241, 0.45)',
          outer: 'rgba(99, 102, 241, 0.22)',
        };
      case 'interrupted':
        return {
          core: theme.accentSecondary,
          glow: 'rgba(16, 185, 129, 0.42)',
          outer: 'rgba(16, 185, 129, 0.2)',
        };
      case 'error':
        return {
          core: theme.accentDanger,
          glow: 'rgba(239, 68, 68, 0.4)',
          outer: 'rgba(239, 68, 68, 0.2)',
        };
      default:
        // idle
        return {
          core: wakeWordEnabled ? theme.accentPrimary : theme.textMuted,
          glow: wakeWordEnabled ? 'rgba(99, 102, 241, 0.22)' : 'rgba(100, 116, 139, 0.12)',
          outer: wakeWordEnabled ? 'rgba(99, 102, 241, 0.12)' : 'rgba(100, 116, 139, 0.08)',
        };
    }
  };

  const colors = getStateColors();

  const spinInterpolation = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.container}>
      {/* Wake Detection Expansion Ripple */}
      <Animated.View
        style={[
          styles.wakeRipple,
          {
            borderColor: colors.core,
            transform: [{ scale: rippleScale }],
            opacity: rippleOpacity,
          },
        ]}
      />

      {/* Outermost Atmospheric Glow */}
      <Animated.View
        style={[
          styles.glowRing,
          {
            backgroundColor: colors.glow,
            transform: [
              {
                scale:
                  state === 'speaking'
                    ? speakingPulse
                    : state === 'listening'
                    ? audioScale
                    : breathAnim,
              },
            ],
          },
        ]}
      />

      {/* Thinking Orbital Satellite Dots Ring */}
      {state === 'processing' && (
        <Animated.View
          style={[
            styles.orbitRing,
            {
              transform: [{ rotate: spinInterpolation }],
            },
          ]}
        >
          <View style={[styles.orbitDot, { backgroundColor: colors.core, top: 4, left: '50%' }]} />
          <View style={[styles.orbitDot, { backgroundColor: colors.core, bottom: 4, left: '50%' }]} />
          <View style={[styles.orbitDot, { backgroundColor: colors.core, top: '50%', right: 4 }]} />
        </Animated.View>
      )}

      {/* Middle Concentric Ring */}
      <Animated.View
        style={[
          styles.middleRing,
          {
            borderColor: colors.outer,
            transform: [
              {
                scale:
                  state === 'listening'
                    ? audioScale
                    : state === 'speaking'
                    ? speakingPulse
                    : breathAnim,
              },
            ],
          },
        ]}
      />

      {/* Central Solid AI Core Orb matching Siri aesthetic */}
      <Animated.View
        style={[
          styles.coreOrb,
          {
            backgroundColor: 'transparent',
            shadowColor: '#EC4899',
            transform: [
              {
                scale:
                  state === 'listening'
                    ? audioScale
                    : state === 'speaking'
                    ? speakingPulse
                    : breathAnim,
              },
            ],
          },
        ]}
      >
        <Svg width={96} height={96} viewBox="0 0 96 96">
          <Defs>
            <RadialGradient id="siriOrbGrad" cx="45%" cy="38%" rx="52%" ry="52%" fx="42%" fy="35%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
              <Stop offset="26%" stopColor="#00E5FF" stopOpacity="0.95" />
              <Stop offset="55%" stopColor="#EC4899" stopOpacity="0.95" />
              <Stop offset="80%" stopColor="#8B5CF6" stopOpacity="0.9" />
              <Stop offset="100%" stopColor="#312E81" stopOpacity="0.88" />
            </RadialGradient>
          </Defs>
          <Circle cx="48" cy="48" r="48" fill="url(#siriOrbGrad)" />
        </Svg>
      </Animated.View>

      {/* Audio Reactive Waveform Bars (Active when Listening) */}
      {state === 'listening' && (
        <View style={styles.waveformContainer}>
          {barAnims.map((anim, idx) => (
            <Animated.View
              key={idx}
              style={[
                styles.waveBar,
                {
                  height: anim,
                  backgroundColor: colors.core,
                },
              ]}
            />
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: 220,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wakeRipple: {
    position: 'absolute',
    width: 170,
    height: 170,
    borderRadius: 85,
    borderWidth: 2,
  },
  glowRing: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
  },
  orbitRing: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
  },
  orbitDot: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  middleRing: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 2,
  },
  coreOrb: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 12,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
  },
  innerHighlight: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  waveformContainer: {
    position: 'absolute',
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 60,
  },
  waveBar: {
    width: 4,
    borderRadius: 2,
  },
});
