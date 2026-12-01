import React, { useEffect } from 'react';
import {
  View,
  StyleSheet,
  Image,
  Platform,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  RadialGradient,
  LinearGradient,
  Stop,
  Path,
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

  // ─── UI-Thread Reanimated Shared Values ──────────────────────────────────
  const breathAnim = useSharedValue(1);
  const audioScale = useSharedValue(1);
  const orbitalAnim = useSharedValue(0);
  const ring1 = useSharedValue(0);
  const ring2 = useSharedValue(0);
  const ring3 = useSharedValue(0);

  // ─── 1. Idle Subtle Breathing (UI Thread) ────────────────────────────────
  useEffect(() => {
    if (isStatic) {
      cancelAnimation(breathAnim);
      breathAnim.value = 1;
      return;
    }

    breathAnim.value = withRepeat(
      withSequence(
        withTiming(1.025, { duration: 3000, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 3000, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );

    return () => {
      cancelAnimation(breathAnim);
      breathAnim.value = 1;
    };
  }, [breathAnim, isStatic]);

  // ─── 1b. Always-On Orbital Spin (UI Thread) ──────────────────────────────
  useEffect(() => {
    if (isStatic) {
      cancelAnimation(orbitalAnim);
      orbitalAnim.value = 0;
      return;
    }

    orbitalAnim.value = 0;
    orbitalAnim.value = withRepeat(
      withTiming(1, {
        duration: state === 'processing' ? 1200 : 4000,
        easing: Easing.linear,
      }),
      -1,
      false
    );

    return () => {
      cancelAnimation(orbitalAnim);
    };
  }, [orbitalAnim, isStatic, state]);

  // ─── 2. Listening Expanding Rings (UI Thread) ────────────────────────────
  useEffect(() => {
    if (isStatic || state !== 'listening') {
      cancelAnimation(ring1);
      cancelAnimation(ring2);
      cancelAnimation(ring3);
      ring1.value = 0;
      ring2.value = 0;
      ring3.value = 0;
      return;
    }

    const startRing = (sv: SharedValue<number>, delayMs: number) => {
      sv.value = 0;
      sv.value = withDelay(
        delayMs,
        withRepeat(
          withSequence(
            withTiming(1, { duration: 1800, easing: Easing.out(Easing.ease) }),
            withTiming(0, { duration: 0 })
          ),
          -1,
          false
        )
      );
    };

    startRing(ring1, 0);
    startRing(ring2, 600);
    startRing(ring3, 1200);

    return () => {
      cancelAnimation(ring1);
      cancelAnimation(ring2);
      cancelAnimation(ring3);
    };
  }, [state, isStatic, ring1, ring2, ring3]);

  // ─── 3. Audio-Reactive Scale Boost (UI-Thread Spring) ────────────────────
  useEffect(() => {
    if (isStatic) {
      audioScale.value = 1;
      return;
    }

    if (state === 'listening' || state === 'speaking') {
      const clamped = Math.max(0, Math.min(1, audioLevel));
      const targetScale = 1 + clamped * 0.12;
      audioScale.value = withSpring(targetScale, {
        damping: 12,
        stiffness: 240,
        mass: 0.6,
      });
    } else {
      audioScale.value = withTiming(1, { duration: 200 });
    }
  }, [audioLevel, state, audioScale, isStatic]);

  const orbitalAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${orbitalAnim.value * 360}deg` }],
  }));

  const orbBodyAnimatedStyle = useAnimatedStyle(() => ({
    transform: isStatic
      ? []
      : [{ scale: breathAnim.value * audioScale.value }],
  }));

  const ring1Style = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(ring1.value, [0, 1], [1.02, 1.85], Extrapolation.CLAMP) }],
    opacity: interpolate(ring1.value, [0, 0.25, 0.75, 1], [0.75, 0.55, 0.2, 0], Extrapolation.CLAMP),
  }));

  const ring2Style = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(ring2.value, [0, 1], [1.02, 1.85], Extrapolation.CLAMP) }],
    opacity: interpolate(ring2.value, [0, 0.25, 0.75, 1], [0.75, 0.55, 0.2, 0], Extrapolation.CLAMP),
  }));

  const ring3Style = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(ring3.value, [0, 1], [1.02, 1.85], Extrapolation.CLAMP) }],
    opacity: interpolate(ring3.value, [0, 0.25, 0.75, 1], [0.75, 0.55, 0.2, 0], Extrapolation.CLAMP),
  }));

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
  const renderListeningRing = (animatedStyle: ReturnType<typeof useAnimatedStyle>, key: number) => (
    <Animated.View
      key={key}
      style={[
        styles.listeningRing,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: DesignTokens.orb.palette.blueMid,
        },
        animatedStyle,
      ]}
    />
  );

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
          {renderListeningRing(ring1Style, 1)}
          {renderListeningRing(ring2Style, 2)}
          {renderListeningRing(ring3Style, 3)}
        </View>
      )}

      {/* ── 3. Always-On Subtle Orbital Rim ── */}
      {!isStatic && (
        <Animated.View
          style={[
            styles.centerAbsolute,
            orbitalAnimatedStyle,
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
          },
          orbBodyAnimatedStyle,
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
