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

      {/* ── 4. Central Blended Orb Icon (replaces static 'K' vector) ── */}
      <Animated.View
        style={[
          styles.sphereWrapper,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            transform: isStatic
              ? []
              : [{ scale: breathAnim }, { scale: audioScale }],
          },
        ]}
      >
        {/* Outer State-Sensitive Halo Ring */}
        <Svg width={size} height={size} viewBox="0 0 120 120" style={styles.centerAbsolute}>
          <Defs>
            <RadialGradient id="haloGrad" cx="50%" cy="50%" r="50%">
              <Stop offset="70%" stopColor={halo.glow} stopOpacity="0" />
              <Stop offset="88%" stopColor={halo.stop1} stopOpacity={halo.opacity * 0.7} />
              <Stop offset="100%" stopColor={halo.stop2} stopOpacity={halo.opacity} />
            </RadialGradient>
          </Defs>
          <Circle cx="60" cy="60" r="59" fill="url(#haloGrad)" />
        </Svg>

        {/* Circular Transparent Orb Image centered cleanly inside the halo */}
        <Image
          source={ASSISTANT_ICON_IMG}
          style={{
            width: size * 0.92,
            height: size * 0.92,
          }}
          resizeMode="contain"
        />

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
