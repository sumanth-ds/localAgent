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
const ASSISTANT_ICON_IMG = require('../../../assets/assistant-icon.png');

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

  // Speaking Flanking Waveform Bars (4 left + 4 right)
  const waveBars = useRef(
    [0.4, 0.7, 1.0, 0.6, 0.6, 1.0, 0.7, 0.4].map((v) => new Animated.Value(v))
  ).current;
  const speakingPhase = useRef(new Animated.Value(0)).current;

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

  // ─── 4. Speaking Flanking Waveform Bars Animation ─────────────────────────
  useEffect(() => {
    if (isStatic || state !== 'speaking') {
      speakingPhase.setValue(0);
      return;
    }

    const spkLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(speakingPhase, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: false,
        }),
        Animated.timing(speakingPhase, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: false,
        }),
      ])
    );
    spkLoop.start();

    const listenerId = speakingPhase.addListener(({ value }) => {
      waveBars.forEach((anim, i) => {
        const offset = Math.sin(value * Math.PI * 2 + i * 0.7);
        const target = Math.max(0.25, Math.min(1.2, 0.4 + (offset + 1) * 0.35));
        anim.setValue(target);
      });
    });

    return () => {
      spkLoop.stop();
      speakingPhase.removeListener(listenerId);
    };
  }, [state, isStatic, speakingPhase, waveBars]);

  // ─── 5. Audio-Reactive Scale Boost ────────────────────────────────────────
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

  // Waveform Bar heights (flanking speaking bars - animated)
  const leftBars = [0, 1, 2, 3];
  const rightBars = [4, 5, 6, 7];
  const baseBarHeight = size * 0.45;

  // Static idle bar heights (from reference image: short-mid-tall-mid)
  const idleBarScale = [0.35, 0.60, 0.90, 0.60];

  return (
    <View style={[styles.root, { width: size * 2.0, height: size * 1.6 }]}>

      {/* ── BACKGROUND AURA: Soft radial glow blending with light UI ── */}
      <View
        style={[
          styles.centerAbsolute,
          {
            width: size * 2.0,
            height: size * 2.0,
            borderRadius: size,
            backgroundColor: 'transparent',
            // On iOS use shadow for glow; on Android it won't show (acceptable)
            ...Platform.select({
              ios: {
                shadowColor: DesignTokens.orb.palette.cyan,
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: halo.opacity * 0.4,
                shadowRadius: size * 0.6,
              },
            }),
          },
        ]}
        pointerEvents="none"
      />

      {/* ── CONCENTRIC BACKGROUND RINGS (always visible, blends with UI) ── */}
      <View style={styles.centerAbsolute} pointerEvents="none">
        {[1.55, 1.30, 1.10].map((scale, i) => (
          <View
            key={`static-ring-${i}`}
            style={{
              position: 'absolute',
              width: size * scale,
              height: size * scale,
              borderRadius: (size * scale) / 2,
              borderWidth: 1,
              borderColor: DesignTokens.orb.palette.cyan,
              opacity: 0.08 + i * 0.04,
            }}
          />
        ))}
      </View>

      {/* ── 1. Speaking/Listening State: Left Flanking Audio Waveform Bars ── */}
      <View
        style={[
          styles.flankingWaveform,
          { right: size * 1.0 + 6 },
        ]}
      >
        {(!isStatic && (state === 'speaking' || state === 'listening'))
          ? leftBars.map((idx) => {
              const h = Animated.multiply(waveBars[idx], baseBarHeight);
              return (
                <Animated.View
                  key={idx}
                  style={[
                    styles.waveformBar,
                    {
                      height: h,
                      backgroundColor: DesignTokens.orb.palette.cyan,
                      shadowColor: DesignTokens.orb.palette.cyan,
                      shadowOffset: { width: 0, height: 0 },
                      shadowOpacity: 0.8,
                      shadowRadius: 4,
                    },
                  ]}
                />
              );
            })
          : idleBarScale.map((scale, idx) => (
              // Static blended bars always visible (matches reference image)
              <View
                key={`idle-left-${idx}`}
                style={[
                  styles.waveformBar,
                  {
                    height: baseBarHeight * scale,
                    backgroundColor: DesignTokens.orb.palette.blueMid,
                    opacity: 0.5 + scale * 0.2,
                  },
                ]}
              />
            ))
        }
      </View>

      {/* ── 2. Listening State: Concentric Radiating Rings ── */}
      {!isStatic && state === 'listening' && (
        <View style={styles.centerAbsolute} pointerEvents="none">
          {renderListeningRing(ring1, 1)}
          {renderListeningRing(ring2, 2)}
          {renderListeningRing(ring3, 3)}
        </View>
      )}

      {/* ── 3. Always-On Orbital Ring (blended, matches reference image) ── */}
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
          <Svg width={size * 1.45} height={size * 1.45} viewBox="0 0 160 160">
            <Defs>
              {/* Bright glowing arc — cyan/white like the reference */}
              <LinearGradient id="orbitalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor={DesignTokens.colors.white} stopOpacity="0.95" />
                <Stop offset="25%" stopColor={DesignTokens.orb.palette.cyan} stopOpacity="0.85" />
                <Stop offset="55%" stopColor={DesignTokens.orb.palette.blueDeep} stopOpacity="0.4" />
                <Stop offset="100%" stopColor={DesignTokens.orb.palette.navyDeep} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            {/* Main glowing orbital arc */}
            <Path
              d="M 80 10 A 70 30 0 0 1 150 80"
              stroke="url(#orbitalGrad)"
              strokeWidth={state === 'processing' ? 3.5 : 2.5}
              strokeLinecap="round"
              fill="none"
            />
            {/* Counter accent arc (subtle, bottom-left) */}
            <Path
              d="M 80 150 A 70 30 0 0 1 20 90"
              stroke={DesignTokens.orb.palette.blueMid}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeOpacity="0.4"
              fill="none"
            />
            {/* Satellite dot at the leading tip of the orbital (top-right) */}
            <Circle
              cx="148"
              cy="82"
              r="5"
              fill={DesignTokens.orb.palette.cyan}
              fillOpacity="0.95"
            />
            <Circle
              cx="148"
              cy="82"
              r="8"
              fill={DesignTokens.orb.palette.cyan}
              fillOpacity="0.25"
            />
          </Svg>
        </Animated.View>
      )}

      {/* ── 4. Central 3D Blue Glass Sphere with 'K' Logo ── */}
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
              <Stop offset="75%" stopColor={halo.glow} stopOpacity="0" />
              <Stop offset="90%" stopColor={halo.stop1} stopOpacity={halo.opacity * 0.6} />
              <Stop offset="100%" stopColor={halo.stop2} stopOpacity={halo.opacity} />
            </RadialGradient>

            {/* 3D Glass Sphere Body */}
            <RadialGradient id="sphereGrad" cx="42%" cy="28%" r="66%">
              <Stop offset="0%" stopColor={DesignTokens.orb.palette.blueLight} stopOpacity="1" />
              <Stop offset="20%" stopColor={DesignTokens.orb.palette.bluePrimary} stopOpacity="1" />
              <Stop offset="50%" stopColor={DesignTokens.orb.palette.blueDeep} stopOpacity="1" />
              <Stop offset="76%" stopColor={DesignTokens.orb.palette.blueDark} stopOpacity="1" />
              <Stop offset="92%" stopColor={DesignTokens.orb.palette.navyDeep} stopOpacity="1" />
              <Stop offset="100%" stopColor={DesignTokens.orb.palette.navyMidnight} stopOpacity="1" />
            </RadialGradient>

            {/* Top Specular Curved Highlight */}
            <LinearGradient id="specularGrad" x1="30%" y1="0%" x2="55%" y2="80%">
              <Stop offset="0%" stopColor={DesignTokens.colors.white} stopOpacity="0.88" />
              <Stop offset="45%" stopColor={DesignTokens.colors.white} stopOpacity="0.32" />
              <Stop offset="85%" stopColor={DesignTokens.orb.palette.blueLight} stopOpacity="0.06" />
              <Stop offset="100%" stopColor={DesignTokens.orb.palette.bluePrimary} stopOpacity="0" />
            </LinearGradient>

            {/* Bottom Caustic Rim Accent */}
            <RadialGradient id="bottomRim" cx="30%" cy="85%" r="42%">
              <Stop
                offset="0%"
                stopColor={state === 'success' ? DesignTokens.orb.success.stop1 : state === 'error' ? DesignTokens.orb.error.stop1 : DesignTokens.orb.palette.purpleSoft}
                stopOpacity="0.75"
              />
              <Stop offset="50%" stopColor={DesignTokens.orb.palette.indigoGlow} stopOpacity="0.3" />
              <Stop offset="100%" stopColor={DesignTokens.orb.palette.navyDeep} stopOpacity="0" />
            </RadialGradient>

            {/* Brand Badge — light disc keeps the navy K legible and makes the
                mark read like an organization logo rather than a decal. */}
            <RadialGradient id="badgeGrad" cx="38%" cy="30%" r="72%">
              <Stop offset="0%" stopColor={DesignTokens.colors.white} stopOpacity="1" />
              <Stop offset="55%" stopColor={DesignTokens.orb.palette.slateLight} stopOpacity="1" />
              <Stop offset="82%" stopColor={DesignTokens.orb.palette.bluePale} stopOpacity="1" />
              <Stop offset="100%" stopColor={DesignTokens.orb.palette.blueIce} stopOpacity="1" />
            </RadialGradient>
            <LinearGradient id="badgeHighlight" x1="20%" y1="0%" x2="60%" y2="100%">
              <Stop offset="0%" stopColor={DesignTokens.colors.white} stopOpacity="0.95" />
              <Stop offset="60%" stopColor={DesignTokens.colors.white} stopOpacity="0.18" />
              <Stop offset="100%" stopColor={DesignTokens.colors.white} stopOpacity="0" />
            </LinearGradient>
          </Defs>

          {/* Outer Halo Glow */}
          <Circle cx="60" cy="60" r="58" fill="url(#haloGrad)" />

          {/* 3D Sphere Body */}
          <Circle cx="60" cy="60" r="54" fill="url(#sphereGrad)" />

          {/* Bottom Caustic Glow */}
          <Circle cx="60" cy="60" r="54" fill="url(#bottomRim)" />

          {/* Brand Badge: soft shadow ring + illuminated disc + hairline rim.
              Drawn beneath the glass reflection so the mark appears embedded
              inside the sphere rather than pasted on top. */}
          <Circle cx="60" cy="60" r="34.5" fill={DesignTokens.orb.palette.navyMidnight} opacity="0.28" />
          <Circle
            cx="60"
            cy="60"
            r="33"
            fill="url(#badgeGrad)"
            stroke={DesignTokens.colors.white}
            strokeWidth="1.2"
            strokeOpacity="0.9"
          />
          <Circle
            cx="60"
            cy="60"
            r="36.4"
            stroke={DesignTokens.orb.palette.blueIce}
            strokeWidth="1"
            strokeOpacity="0.55"
            fill="none"
          />
          {/* Curved top highlight across the badge */}
          <Ellipse cx="52" cy="48" rx="21" ry="11" fill="url(#badgeHighlight)" />

          {/* Top Glass Lens Reflection */}
          <Ellipse cx="54" cy="28" rx="32" ry="16" fill="url(#specularGrad)" />

          {/* Thin Glass Edge Rim */}
          <Circle
            cx="60"
            cy="60"
            r="53.5"
            stroke={DesignTokens.colors.white}
            strokeWidth="0.8"
            strokeOpacity="0.5"
            fill="none"
          />
        </Svg>

        {/* Central Source 'K' Vector Logo — enlarged inside the brand badge */}
        <Image
          source={ASSISTANT_ICON_IMG}
          style={[styles.kLogoImage, { width: size * 0.56, height: size * 0.56 }]}
          resizeMode="contain"
        />

        {/* ── 5. Success State: Green Check Badge (Matching Blender Guide) ── */}
        {!isStatic && state === 'success' && (
          <View style={[styles.badgeContainer, { backgroundColor: DesignTokens.colors.accentSecondary }]}>
            <AppIcon name="check" size={12} color={DesignTokens.colors.textPrimary} />
          </View>
        )}

        {/* ── 6. Error State: Red Warning Badge (Matching Blender Guide) ── */}
        {!isStatic && state === 'error' && (
          <View style={[styles.badgeContainer, { backgroundColor: DesignTokens.colors.accentDanger }]}>
            <AppIcon name="alert" size={12} color={DesignTokens.colors.textPrimary} />
          </View>
        )}
      </Animated.View>

      {/* ── 7. Speaking/Listening State: Right Flanking Audio Waveform Bars ── */}
      <View
        style={[
          styles.flankingWaveform,
          { left: size * 1.0 + 6 },
        ]}
      >
        {(!isStatic && (state === 'speaking' || state === 'listening'))
          ? rightBars.map((idx) => {
              const h = Animated.multiply(waveBars[idx], baseBarHeight);
              return (
                <Animated.View
                  key={idx}
                  style={[
                    styles.waveformBar,
                    {
                      height: h,
                      backgroundColor: DesignTokens.orb.palette.cyan,
                      shadowColor: DesignTokens.orb.palette.cyan,
                      shadowOffset: { width: 0, height: 0 },
                      shadowOpacity: 0.8,
                      shadowRadius: 4,
                    },
                  ]}
                />
              );
            })
          : idleBarScale.map((scale, idx) => (
              // Static blended bars always visible (matches reference image)
              <View
                key={`idle-right-${idx}`}
                style={[
                  styles.waveformBar,
                  {
                    height: baseBarHeight * scale,
                    backgroundColor: DesignTokens.orb.palette.blueMid,
                    opacity: 0.5 + scale * 0.2,
                  },
                ]}
              />
            ))
        }
      </View>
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
