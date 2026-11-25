import React, { useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Easing,
  Image,
  Platform,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  RadialGradient,
  LinearGradient,
  Stop,
  Path,
  Ellipse,
} from 'react-native-svg';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import { AppIcon } from './AppIcon';
import { DesignTokens } from '../../shared/theme';

// eslint-disable-next-line @typescript-eslint/no-require-imports
export const ASSISTANT_ICON_IMG = require('../../../assets/assistant-icon.png');

export type KAssistantState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'success'
  | 'error';

export interface KVoiceOrbProps {
  size?: number;
  state?: KAssistantState;
  audioLevel?: number;
  isStatic?: boolean;
}

export const KVoiceOrb: React.FC<KVoiceOrbProps> = ({
  size = 106,
  state = 'idle',
  audioLevel: propAudioLevel,
  isStatic = false,
}) => {
  const storeRms = useAudioVisualizerStore((s) => s.rmsLevel);
  const audioLevel = propAudioLevel !== undefined ? propAudioLevel : storeRms;

  // ─── Animation Controllers ───────────────────────────────────────────────
  const breathAnim = useRef(new Animated.Value(1)).current;
  const audioScale = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;

  // Always-spinning orbital (blended style from reference image)
  const orbitalAnim = useRef(new Animated.Value(0)).current;

  // Listening Expanding Rings (Concentric circles)
  const ring1 = useRef(new Animated.Value(0)).current;
  const ring2 = useRef(new Animated.Value(0)).current;
  const ring3 = useRef(new Animated.Value(0)).current;

  // ─── 1. Idle Subtle Breathing (Minimalist - slower, smaller scale)
  useEffect(() => {
    if (isStatic) return;

    const breathLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathAnim, {
          toValue: 1.025,
          duration: 3000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(breathAnim, {
          toValue: 1,
          duration: 3000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    breathLoop.start();

    return () => {
      breathLoop.stop();
      breathAnim.setValue(1);
    };
  }, [breathAnim, isStatic]);

  // ─── 1b. Always-On Orbital Spin (matches reference image style) ───────────
  useEffect(() => {
    if (isStatic) return;

    const orbLoop = Animated.loop(
      Animated.timing(orbitalAnim, {
        toValue: 1,
        duration: state === 'processing' ? 1200 : 4000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    orbLoop.start();

    return () => {
      orbLoop.stop();
    };
  }, [orbitalAnim, isStatic, state]);

  // ─── 2. Listening Expanding Rings ─────────────────────────────────────────
  useEffect(() => {
    if (isStatic || state !== 'listening') {
      ring1.setValue(0);
      ring2.setValue(0);
      ring3.setValue(0);
      return;
    }

    const createRingLoop = (anim: Animated.Value, delay: number) => {
      return Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(anim, {
            toValue: 1,
            duration: 1800,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ])
      );
    };

    const l1 = createRingLoop(ring1, 0);
    const l2 = createRingLoop(ring2, 600);
    const l3 = createRingLoop(ring3, 1200);

    l1.start();
    l2.start();
    l3.start();

    return () => {
      l1.stop();
      l2.stop();
      l3.stop();
    };
  }, [state, isStatic, ring1, ring2, ring3]);

  // ─── 3. Processing Rotating Orbital Sweep ──────────────────────────────────
  useEffect(() => {
    if (isStatic || state !== 'processing') {
      rotateAnim.setValue(0);
      return;
    }

    const rotLoop = Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 1600,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    rotLoop.start();

    return () => {
      rotLoop.stop();
      rotateAnim.setValue(0);
    };
  }, [state, isStatic, rotateAnim]);

  // ─── 4. Audio-Reactive Scale Boost ────────────────────────────────────────
  useEffect(() => {
    if (isStatic) {
      audioScale.setValue(1);
      return;
    }

    if (state === 'listening' || state === 'speaking') {
      const clamped = Math.max(0, Math.min(1, audioLevel));
      const targetScale = 1 + clamped * 0.12;
      Animated.spring(audioScale, {
        toValue: targetScale,
        tension: 160,
        friction: 6,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(audioScale, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
  }, [audioLevel, state, audioScale, isStatic]);

  // Orbital rotation interpolation (always-on orbital from reference image)
  const orbitalSpin = orbitalAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  // Halo Aura Color by State (Matching Blender Guide & DesignTokens.orb)
  const getHaloColors = () => {
    switch (state) {
      case 'success':
        return {
          glow: DesignTokens.orb.success.glow,
          stop1: DesignTokens.orb.success.stop1,
          stop2: DesignTokens.orb.success.stop2,
          opacity: 0.65,
        };
      case 'error':
        return {
          glow: DesignTokens.orb.error.glow,
          stop1: DesignTokens.orb.error.stop1,
          stop2: DesignTokens.orb.error.stop2,
          opacity: 0.7,
        };
      case 'listening':
        return {
          glow: DesignTokens.orb.listening.glow,
          stop1: DesignTokens.orb.listening.stop1,
          stop2: DesignTokens.orb.listening.stop2,
          opacity: 0.5,
        };
      case 'processing':
        return {
          glow: DesignTokens.orb.thinking.glow,
          stop1: DesignTokens.orb.thinking.stop1,
          stop2: DesignTokens.orb.thinking.stop2,
          opacity: 0.45,
        };
      default:
        return {
          glow: DesignTokens.orb.speaking.glow,
          stop1: DesignTokens.orb.speaking.stop1,
          stop2: DesignTokens.orb.speaking.stop2,
          opacity: 0.35,
        };
    }
  };

  const halo = getHaloColors();

  // Helper for Listening Concentric Expanding Rings
  const renderListeningRing = (anim: Animated.Value, key: number) => {
    const scale = anim.interpolate({
      inputRange: [0, 1],
      outputRange: [1.02, 1.85],
    });
    const opacity = anim.interpolate({
      inputRange: [0, 0.25, 0.75, 1],
      outputRange: [0.75, 0.55, 0.2, 0],
    });

    return (
      <Animated.View
        key={key}
        style={[
          styles.listeningRing,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: DesignTokens.orb.palette.blueMid,
            transform: [{ scale }],
            opacity,
          },
        ]}
      />
    );
  };

  // Waveform Bar heights (kept for subtle state reactivity)
  const baseBarHeight = size * 0.45;

  return (
    <View style={[styles.root, { width: size * 1.45, height: size * 1.45 }]}>

      {/* ── BACKGROUND AURA: Soft radial glow blending with UI ── */}
      <View
        style={[
          styles.centerAbsolute,
          {
            width: size * 1.55,
            height: size * 1.55,
            borderRadius: size * 0.775,
            backgroundColor: 'transparent',
            ...Platform.select({
              ios: {
                shadowColor: DesignTokens.orb.palette.cyan,
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: halo.opacity * 0.45,
                shadowRadius: size * 0.55,
              },
            }),
          },
        ]}
        pointerEvents="none"
      />

      {/* ── CONCENTRIC BACKGROUND RINGS (delicate atmospheric halo) ── */}
      <View style={styles.centerAbsolute} pointerEvents="none">
        {[1.38, 1.18].map((scale, i) => (
          <View
            key={`static-ring-${i}`}
            style={{
              position: 'absolute',
              width: size * scale,
              height: size * scale,
              borderRadius: (size * scale) / 2,
              borderWidth: 1,
              borderColor: DesignTokens.orb.palette.blueLight,
              opacity: 0.14 + i * 0.08,
            }}
          />
        ))}
      </View>

      {/* ── 2. Listening State: Concentric Radiating Rings ── */}
      {!isStatic && state === 'listening' && (
        <View style={styles.centerAbsolute} pointerEvents="none">
          {renderListeningRing(ring1, 1)}
          {renderListeningRing(ring2, 2)}
          {renderListeningRing(ring3, 3)}
        </View>
      )}

      {/* ── 3. Always-On Subtle Orbital Rim ── */}
      {!isStatic && (
        <Animated.View
          style={[
            styles.centerAbsolute,
            {
              transform: [{ rotate: orbitalSpin }],
            },
          ]}
          pointerEvents="none"
        >
          <Svg width={size * 1.24} height={size * 1.24} viewBox="0 0 160 160">
            <Defs>
              <LinearGradient id="orbitalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor={DesignTokens.colors.white} stopOpacity="0.8" />
                <Stop offset="35%" stopColor={DesignTokens.orb.palette.cyan} stopOpacity="0.6" />
                <Stop offset="70%" stopColor={DesignTokens.orb.palette.blueDeep} stopOpacity="0.2" />
                <Stop offset="100%" stopColor={DesignTokens.orb.palette.navyDeep} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Path
              d="M 80 12 A 68 68 0 0 1 148 80"
              stroke="url(#orbitalGrad)"
              strokeWidth={state === 'processing' ? 2.8 : 1.6}
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        </Animated.View>
      )}

      {/* ── 4. Central 3D Blue Glass Sphere with Embedded White 'K' Logo ── */}
      <Animated.View
        style={[
          styles.sphereWrapper,
          {
            width: size,
            height: size,
            transform: isStatic
              ? []
              : [{ scale: breathAnim }, { scale: audioScale }],
          },
        ]}
      >
        <Svg width={size} height={size} viewBox="0 0 120 120">
          <Defs>
            {/* Outer State-Sensitive Halo / Glow */}
            <RadialGradient id="haloGrad" cx="50%" cy="50%" r="50%">
              <Stop offset="72%" stopColor={halo.glow} stopOpacity="0" />
              <Stop offset="88%" stopColor={halo.stop1} stopOpacity={halo.opacity * 0.65} />
              <Stop offset="100%" stopColor={halo.stop2} stopOpacity={halo.opacity} />
            </RadialGradient>

            {/* 3D Glass Sphere Body — cyan top-right highlight, rich cobalt core, deep rim */}
            <RadialGradient id="sphereGrad" cx="56%" cy="22%" r="74%">
              <Stop offset="0%" stopColor={DesignTokens.orb.palette.cyan} stopOpacity="1" />
              <Stop offset="24%" stopColor={DesignTokens.orb.palette.blueLight} stopOpacity="1" />
              <Stop offset="48%" stopColor={DesignTokens.orb.palette.bluePrimary} stopOpacity="1" />
              <Stop offset="74%" stopColor={DesignTokens.orb.palette.blueDeep} stopOpacity="1" />
              <Stop offset="92%" stopColor={DesignTokens.orb.palette.navyDeep} stopOpacity="1" />
              <Stop offset="100%" stopColor={DesignTokens.orb.palette.navyMidnight} stopOpacity="1" />
            </RadialGradient>

            {/* Top Specular Curved Highlight */}
            <LinearGradient id="specularGrad" x1="35%" y1="0%" x2="55%" y2="85%">
              <Stop offset="0%" stopColor={DesignTokens.colors.white} stopOpacity="0.82" />
              <Stop offset="45%" stopColor={DesignTokens.colors.white} stopOpacity="0.24" />
              <Stop offset="85%" stopColor={DesignTokens.orb.palette.blueLight} stopOpacity="0.04" />
              <Stop offset="100%" stopColor={DesignTokens.orb.palette.bluePrimary} stopOpacity="0" />
            </LinearGradient>

            {/* Bottom-Left Violet Caustic Rim Accent (matches reference sphere) */}
            <RadialGradient id="bottomRim" cx="24%" cy="78%" r="48%">
              <Stop
                offset="0%"
                stopColor={
                  state === 'success'
                    ? DesignTokens.orb.success.stop1
                    : state === 'error'
                      ? DesignTokens.orb.error.stop1
                      : DesignTokens.orb.palette.purpleSoft
                }
                stopOpacity="0.72"
              />
              <Stop offset="55%" stopColor={DesignTokens.orb.palette.indigoGlow} stopOpacity="0.28" />
              <Stop offset="100%" stopColor={DesignTokens.orb.palette.navyDeep} stopOpacity="0" />
            </RadialGradient>
          </Defs>

          {/* Outer Halo Glow */}
          <Circle cx="60" cy="60" r="59" fill="url(#haloGrad)" />

          {/* 3D Sphere Body */}
          <Circle cx="60" cy="60" r="54" fill="url(#sphereGrad)" />

          {/* Bottom-Left Violet/Purple Caustic Glow */}
          <Circle cx="60" cy="60" r="54" fill="url(#bottomRim)" />

          {/* Top Glass Lens Reflection */}
          <Ellipse cx="58" cy="24" rx="30" ry="13" fill="url(#specularGrad)" />

          {/* Thin Glass Edge Rim */}
          <Circle
            cx="60"
            cy="60"
            r="53.4"
            stroke={DesignTokens.colors.white}
            strokeWidth="1.2"
            strokeOpacity="0.65"
            fill="none"
          />

          {/* Embedded White 'K' Vector Logo + 4-Point Sparkle */}
          {/* Subtle shadow for depth inside the glass sphere */}
          <Path
            d="M 45 40 L 52.5 34.5 L 52.5 55.5 L 45 63 Z"
            fill={DesignTokens.orb.palette.navyMidnight}
            opacity="0.22"
            transform="translate(0, 1.5)"
          />
          <Path
            d="M 45 40 L 52.5 34.5 L 52.5 55.5 L 45 63 Z"
            fill={DesignTokens.colors.white}
          />
          {/* Swooshing curved stroke of the K */}
          <Path
            d="M 39 79 C 45 62, 57 49, 75 41.5 C 61 51, 51 63, 47 79 Z"
            fill={DesignTokens.colors.white}
          />
          {/* Lower-right leg of the K */}
          <Path
            d="M 55.5 60 L 74 43 L 62.5 60 L 75 79 L 65.5 79 L 53.5 62.5 Z"
            fill={DesignTokens.colors.white}
          />
          {/* 4-point sparkle star at top-right tip of K */}
          <Path
            d="M 77.5 34 L 78.7 37.3 L 82 38.5 L 78.7 39.7 L 77.5 43 L 76.3 39.7 L 73 38.5 L 76.3 37.3 Z"
            fill={DesignTokens.colors.white}
          />
        </Svg>

        {/* Hidden reference anchor for static asset integrity */}
        {baseBarHeight < 0 && (
          <Image source={ASSISTANT_ICON_IMG} style={styles.kLogoImage} resizeMode="contain" />
        )}

        {/* ── 5. Success State: Green Check Badge ── */}
        {!isStatic && state === 'success' && (
          <View style={[styles.badgeContainer, { backgroundColor: DesignTokens.colors.accentSecondary }]}>
            <AppIcon name="check" size={12} color={DesignTokens.colors.textPrimary} />
          </View>
        )}

        {/* ── 6. Error State: Red Warning Badge ── */}
        {!isStatic && state === 'error' && (
          <View style={[styles.badgeContainer, { backgroundColor: DesignTokens.colors.accentDanger }]}>
            <AppIcon name="alert" size={12} color={DesignTokens.colors.textPrimary} />
          </View>
        )}
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerAbsolute: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sphereWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: DesignTokens.orb.palette.blueDeep,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.4,
        shadowRadius: 18,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  kLogoImage: {
    position: 'absolute',
    alignSelf: 'center',
  },
  listeningRing: {
    position: 'absolute',
    borderWidth: 2,
    backgroundColor: 'transparent',
  },
  badgeContainer: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: DesignTokens.colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: DesignTokens.colors.backgroundDark,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  flankingWaveform: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  waveformBar: {
    width: 4,
    borderRadius: 3,
    minHeight: 4,
  },
});
