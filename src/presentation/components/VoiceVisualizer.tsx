import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Easing, Image } from 'react-native';
import Svg, { Defs, RadialGradient, LinearGradient, Stop, Circle, Path, G } from 'react-native-svg';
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
  size?: number;
}

const WAVE_BAR_FACTORS = [0.45, 0.8, 1.25, 1.6, 1.2, 0.75, 0.4];

export const VoiceVisualizer: React.FC<VoiceVisualizerProps> = ({
  state,
  audioLevel: propAudioLevel,
  wakeWordEnabled = true,
  size = 220,
}) => {
  const theme = useTheme();
  const storeRms = useAudioVisualizerStore((s) => s.rmsLevel);
  const audioLevel = propAudioLevel !== undefined ? propAudioLevel : storeRms;

  // ─── Animation Values ──────────────────────────────────────────────────────
  const breathAnim = useRef(new Animated.Value(1)).current;
  const rippleScale = useRef(new Animated.Value(1)).current;
  const rippleOpacity = useRef(new Animated.Value(0)).current;
  const pulseRing1 = useRef(new Animated.Value(1)).current;
  const pulseRing1Opacity = useRef(new Animated.Value(0)).current;
  const pulseRing2 = useRef(new Animated.Value(1)).current;
  const pulseRing2Opacity = useRef(new Animated.Value(0)).current;

  const rotateAnim = useRef(new Animated.Value(0)).current;
  const petalMorphAnim = useRef(new Animated.Value(1)).current;
  const audioScale = useRef(new Animated.Value(1)).current;
  const speakingPulse = useRef(new Animated.Value(1)).current;

  // Waveform bars dynamic reactive heights
  const barAnims = useRef(WAVE_BAR_FACTORS.map(() => new Animated.Value(8))).current;

  // ─── 1. Idle Breathing Animation ──────────────────────────────────────────
  useEffect(() => {
    let idleLoop: Animated.CompositeAnimation | null = null;
    if (state === 'idle') {
      breathAnim.setValue(1);
      idleLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(breathAnim, {
            toValue: wakeWordEnabled ? 1.04 : 1.02,
            duration: 2200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(breathAnim, {
            toValue: 1,
            duration: 2200,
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

  // ─── 2. Wake Detected / Interrupted Ripple ─────────────────────────────────
  useEffect(() => {
    if (state === 'wakeDetected' || state === 'interrupted') {
      rippleScale.setValue(1);
      rippleOpacity.setValue(0.9);

      Animated.parallel([
        Animated.spring(breathAnim, {
          toValue: 1.15,
          friction: 4,
          tension: 80,
          useNativeDriver: true,
        }),
        Animated.timing(rippleScale, {
          toValue: 1.6,
          duration: 550,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(rippleOpacity, {
          toValue: 0,
          duration: 550,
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

  // ─── 3. Listening State: Reactive Audio & Concentric Pulsing Rings ─────────
  useEffect(() => {
    let pulseLoop: Animated.CompositeAnimation | null = null;
    if (state === 'listening') {
      pulseLoop = Animated.loop(
        Animated.parallel([
          Animated.sequence([
            Animated.timing(pulseRing1, {
              toValue: 1.5,
              duration: 1800,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
            Animated.timing(pulseRing1, {
              toValue: 1.0,
              duration: 0,
              useNativeDriver: true,
            }),
          ]),
          Animated.sequence([
            Animated.timing(pulseRing1Opacity, {
              toValue: 0.7,
              duration: 300,
              useNativeDriver: true,
            }),
            Animated.timing(pulseRing1Opacity, {
              toValue: 0,
              duration: 1500,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
          ]),
          Animated.sequence([
            Animated.delay(600),
            Animated.timing(pulseRing2, {
              toValue: 1.65,
              duration: 1800,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
            Animated.timing(pulseRing2, {
              toValue: 1.0,
              duration: 0,
              useNativeDriver: true,
            }),
          ]),
          Animated.sequence([
            Animated.delay(600),
            Animated.timing(pulseRing2Opacity, {
              toValue: 0.5,
              duration: 300,
              useNativeDriver: true,
            }),
            Animated.timing(pulseRing2Opacity, {
              toValue: 0,
              duration: 1500,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
          ]),
        ])
      );
      pulseLoop.start();
    } else {
      pulseRing1.setValue(1);
      pulseRing1Opacity.setValue(0);
      pulseRing2.setValue(1);
      pulseRing2Opacity.setValue(0);
    }
    return () => {
      pulseLoop?.stop();
    };
  }, [state, pulseRing1, pulseRing1Opacity, pulseRing2, pulseRing2Opacity]);

  // React to voice RMS level
  useEffect(() => {
    if (state === 'listening') {
      const clampedLevel = Math.max(0.04, Math.min(1.0, audioLevel));

      Animated.spring(audioScale, {
        toValue: 1.0 + clampedLevel * 0.32,
        friction: 6,
        tension: 150,
        useNativeDriver: true,
      }).start();

      barAnims.forEach((anim, i) => {
        const factor = WAVE_BAR_FACTORS[i];
        const targetHeight = Math.max(6, Math.min(42, 6 + clampedLevel * factor * 36));
        Animated.spring(anim, {
          toValue: targetHeight,
          friction: 7,
          tension: 170,
          useNativeDriver: false,
        }).start();
      });
    } else {
      audioScale.setValue(1);
      barAnims.forEach((anim) => anim.setValue(6));
    }
  }, [state, audioLevel, audioScale, barAnims]);

  // ─── 4. Processing / Thinking: Morphing Orbit & Continuous Rotation ────────
  useEffect(() => {
    let spinLoop: Animated.CompositeAnimation | null = null;
    let morphLoop: Animated.CompositeAnimation | null = null;
    if (state === 'processing') {
      rotateAnim.setValue(0);
      spinLoop = Animated.loop(
        Animated.timing(rotateAnim, {
          toValue: 1,
          duration: 2400,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      );
      spinLoop.start();

      morphLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(petalMorphAnim, {
            toValue: 1.18,
            duration: 800,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(petalMorphAnim, {
            toValue: 0.92,
            duration: 800,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ])
      );
      morphLoop.start();
    } else {
      rotateAnim.setValue(0);
      petalMorphAnim.setValue(1);
    }
    return () => {
      spinLoop?.stop();
      morphLoop?.stop();
    };
  }, [state, rotateAnim, petalMorphAnim]);

  // ─── 5. Speaking State: Sound-Reactive Rhythmic Pulses ──────────────────────
  useEffect(() => {
    let speakLoop: Animated.CompositeAnimation | null = null;
    if (state === 'speaking') {
      speakLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(speakingPulse, {
            toValue: 1.15,
            duration: 280,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(speakingPulse, {
            toValue: 0.97,
            duration: 280,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
        ])
      );
      speakLoop.start();
    } else {
      speakingPulse.setValue(1);
    }
    return () => {
      speakLoop?.stop();
    };
  }, [state, speakingPulse]);

  // ─── State Colors & Radiance ──────────────────────────────────────────────
  const getStatePalette = () => {
    switch (state) {
      case 'wakeDetected':
      case 'interrupted':
        return {
          rim: '#A7F3D0',
          glow: 'rgba(52, 211, 153, 0.45)',
          outer: 'rgba(16, 185, 129, 0.22)',
          accent: '#10B981',
        };
      case 'listening':
        return {
          rim: '#E0E7FF',
          glow: 'rgba(99, 102, 241, 0.55)',
          outer: 'rgba(6, 182, 212, 0.28)',
          accent: '#06B6D4',
        };
      case 'processing':
        return {
          rim: '#F5D0FE',
          glow: 'rgba(192, 38, 211, 0.55)',
          outer: 'rgba(139, 92, 246, 0.32)',
          accent: '#8B5CF6',
        };
      case 'speaking':
        return {
          rim: '#DDD6FE',
          glow: 'rgba(139, 92, 246, 0.6)',
          outer: 'rgba(236, 72, 153, 0.35)',
          accent: '#EC4899',
        };
      case 'error':
        return {
          rim: '#FECACA',
          glow: 'rgba(239, 68, 68, 0.45)',
          outer: 'rgba(239, 68, 68, 0.2)',
          accent: '#EF4444',
        };
      default:
        // idle
        return {
          rim: wakeWordEnabled ? 'rgba(255, 255, 255, 0.88)' : 'rgba(148, 163, 184, 0.5)',
          glow: wakeWordEnabled ? 'rgba(139, 92, 246, 0.38)' : 'rgba(71, 85, 105, 0.15)',
          outer: wakeWordEnabled ? 'rgba(99, 102, 241, 0.18)' : 'rgba(71, 85, 105, 0.08)',
          accent: theme.accentPrimary,
        };
    }
  };

  const palette = getStatePalette();

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const activeScale =
    state === 'speaking'
      ? speakingPulse
      : state === 'listening'
      ? audioScale
      : breathAnim;

  const orbSize = 136;

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      {/* ── Outer Pulsing Rings (Listening / Wake Mode) ── */}
      <Animated.View
        style={[
          styles.pulseRing,
          {
            width: orbSize + 56,
            height: orbSize + 56,
            borderRadius: (orbSize + 56) / 2,
            borderColor: palette.accent,
            opacity: pulseRing1Opacity,
            transform: [{ scale: pulseRing1 }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.pulseRing,
          {
            width: orbSize + 76,
            height: orbSize + 76,
            borderRadius: (orbSize + 76) / 2,
            borderColor: palette.glow,
            opacity: pulseRing2Opacity,
            transform: [{ scale: pulseRing2 }],
          },
        ]}
      />

      {/* ── Instant Wake Ripple ── */}
      <Animated.View
        style={[
          styles.wakeRipple,
          {
            width: orbSize + 40,
            height: orbSize + 40,
            borderRadius: (orbSize + 40) / 2,
            borderColor: palette.rim,
            opacity: rippleOpacity,
            transform: [{ scale: rippleScale }],
          },
        ]}
      />

      {/* ── Atmospheric Ambient Radial Glow ── */}
      <Animated.View
        style={[
          styles.ambientGlow,
          {
            width: orbSize + 50,
            height: orbSize + 50,
            borderRadius: (orbSize + 50) / 2,
            backgroundColor: palette.glow,
            transform: [{ scale: activeScale }],
          },
        ]}
      />

      {/* ── Orbiting Satellite Dots during Processing / Thinking ── */}
      {state === 'processing' && (
        <Animated.View
          style={[
            styles.orbitLayer,
            {
              width: orbSize + 34,
              height: orbSize + 34,
              borderRadius: (orbSize + 34) / 2,
              transform: [{ rotate: spin }],
            },
          ]}
        >
          <View style={[styles.orbitDot, { top: -3, left: '50%', backgroundColor: '#00E5FF' }]} />
          <View style={[styles.orbitDot, { bottom: -3, left: '50%', backgroundColor: '#EC4899' }]} />
          <View style={[styles.orbitDot, { top: '50%', right: -3, backgroundColor: '#8B5CF6' }]} />
        </Animated.View>
      )}

      {/* ── Central Siri Orb matching Image 1 ── */}
      <Animated.View
        style={[
          styles.siriOrbContainer,
          {
            width: orbSize,
            height: orbSize,
            borderRadius: orbSize / 2,
            transform: [{ scale: activeScale }],
            shadowColor: palette.accent,
          },
        ]}
      >
        <Svg width={orbSize} height={orbSize} viewBox="0 0 140 140">
          <Defs>
            {/* Dark luminous celestial background sphere */}
            <RadialGradient id="orbBackgroundGrad" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#1E1338" stopOpacity="0.96" />
              <Stop offset="65%" stopColor="#0E0824" stopOpacity="0.98" />
              <Stop offset="92%" stopColor="#060216" stopOpacity="1" />
              <Stop offset="100%" stopColor="#03010B" stopOpacity="1" />
            </RadialGradient>

            {/* Cyan Petal Gradient */}
            <LinearGradient id="cyanPetalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#38BDF8" stopOpacity="0.88" />
              <Stop offset="50%" stopColor="#06B6D4" stopOpacity="0.75" />
              <Stop offset="100%" stopColor="#0891B2" stopOpacity="0.2" />
            </LinearGradient>

            {/* Magenta / Pink Petal Gradient */}
            <LinearGradient id="magentaPetalGrad" x1="0%" y1="100%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#F43F5E" stopOpacity="0.85" />
              <Stop offset="45%" stopColor="#EC4899" stopOpacity="0.75" />
              <Stop offset="100%" stopColor="#D946EF" stopOpacity="0.25" />
            </LinearGradient>

            {/* Electric Violet / Purple Petal Gradient */}
            <LinearGradient id="purplePetalGrad" x1="100%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor="#A855F7" stopOpacity="0.9" />
              <Stop offset="55%" stopColor="#8B5CF6" stopOpacity="0.8" />
              <Stop offset="100%" stopColor="#4338CA" stopOpacity="0.25" />
            </LinearGradient>

            {/* Deep Royal Blue Petal Gradient */}
            <LinearGradient id="bluePetalGrad" x1="50%" y1="0%" x2="50%" y2="100%">
              <Stop offset="0%" stopColor="#60A5FA" stopOpacity="0.85" />
              <Stop offset="60%" stopColor="#3B82F6" stopOpacity="0.75" />
              <Stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.15" />
            </LinearGradient>

            {/* Center Hotspot Flare (pure brilliant white to clear) */}
            <RadialGradient id="centerHotspot" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
              <Stop offset="25%" stopColor="#E0F2FE" stopOpacity="0.95" />
              <Stop offset="60%" stopColor="#C084FC" stopOpacity="0.6" />
              <Stop offset="100%" stopColor="#818CF8" stopOpacity="0" />
            </RadialGradient>

            {/* Thin Glowing Perimeter Rim Gradient */}
            <LinearGradient id="rimGlowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
              <Stop offset="30%" stopColor="#C4B5FD" stopOpacity="0.9" />
              <Stop offset="70%" stopColor="#A78BFA" stopOpacity="0.85" />
              <Stop offset="100%" stopColor="#818CF8" stopOpacity="0.92" />
            </LinearGradient>
          </Defs>

          {/* 1. Deep Space Orb Body */}
          <Circle cx="70" cy="70" r="67" fill="url(#orbBackgroundGrad)" />

          {/* 2. Fluid Organic Siri Petals in Center */}
          <G transform="translate(70, 70)">
            {/* Top Cyan Petal */}
            <Path
              d="M 0 0 C -18 -32, -8 -52, 10 -46 C 26 -40, 20 -18, 0 0 Z"
              fill="url(#cyanPetalGrad)"
            />

            {/* Right Large Blue/Indigo Petal */}
            <Path
              d="M 0 0 C 22 -28, 48 -14, 46 16 C 44 38, 16 32, 0 0 Z"
              fill="url(#bluePetalGrad)"
            />

            {/* Bottom Vibrant Magenta Petal */}
            <Path
              d="M 0 0 C 18 24, 6 48, -20 42 C -36 36, -26 14, 0 0 Z"
              fill="url(#magentaPetalGrad)"
            />

            {/* Left Electric Violet Petal */}
            <Path
              d="M 0 0 C -26 12, -44 -10, -32 -32 C -20 -44, -10 -22, 0 0 Z"
              fill="url(#purplePetalGrad)"
            />

            {/* Secondary Cyan Accent Ribbon */}
            <Path
              d="M 0 0 C -12 -18, 4 -32, 16 -24 C 22 -18, 12 -8, 0 0 Z"
              fill="url(#cyanPetalGrad)"
              opacity="0.9"
            />

            {/* Brilliant Glowing White Center Flare Hotspot */}
            <Circle cx="0" cy="0" r="14" fill="url(#centerHotspot)" />
            <Circle cx="0" cy="0" r="5" fill="#FFFFFF" opacity="0.95" />
          </G>

          {/* 3. Crisp Glowing Perimeter Ring Rim */}
          <Circle
            cx="70"
            cy="70"
            r="67.5"
            stroke="url(#rimGlowGrad)"
            strokeWidth="1.8"
            fill="none"
          />
        </Svg>
        <Image
          source={require('../../../assets/assistant-icon.png')}
          style={{
            position: 'absolute',
            width: orbSize * 0.46,
            height: orbSize * 0.46,
            alignSelf: 'center',
            top: (orbSize - orbSize * 0.46) / 2,
            opacity: 0.95,
          }}
          resizeMode="contain"
        />
      </Animated.View>

      {/* ── Real-time Audio Waveform Bars (Active when Listening) ── */}
      {state === 'listening' && (
        <View style={styles.waveformContainer}>
          {barAnims.map((anim, idx) => (
            <Animated.View
              key={idx}
              style={[
                styles.waveBar,
                {
                  height: anim,
                  backgroundColor: palette.accent,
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
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  pulseRing: {
    position: 'absolute',
    borderWidth: 1.5,
  },
  wakeRipple: {
    position: 'absolute',
    borderWidth: 2,
  },
  ambientGlow: {
    position: 'absolute',
    opacity: 0.5,
  },
  orbitLayer: {
    position: 'absolute',
  },
  orbitDot: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  siriOrbContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.55,
    shadowRadius: 18,
    elevation: 14,
  },
  waveformContainer: {
    position: 'absolute',
    bottom: -6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 48,
  },
  waveBar: {
    width: 3.5,
    borderRadius: 2,
  },
});
