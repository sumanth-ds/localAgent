import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Easing } from 'react-native';
import Svg, {
  Defs,
  RadialGradient,
  LinearGradient,
  Stop,
  Circle,
  Ellipse,
  Path,
  G,
} from 'react-native-svg';

interface AIAssistantHeroOrbProps {
  size?: number;
}

export const AIAssistantHeroOrb: React.FC<AIAssistantHeroOrbProps> = ({ size = 110 }) => {
  const breathAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Gentle breathing scale loop
    const breathLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathAnim, {
          toValue: 1.04,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breathAnim, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    breathLoop.start();

    // Slow ambient rotation for the inner vortex
    const rotateLoop = Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 9000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    rotateLoop.start();

    return () => {
      breathLoop.stop();
      rotateLoop.stop();
    };
  }, [breathAnim, rotateAnim]);

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Animated.View
        style={[
          styles.animatedWrapper,
          {
            transform: [{ scale: breathAnim }],
          },
        ]}
      >
        <Svg width={size} height={size} viewBox="0 0 120 120">
          <Defs>
            {/* Ambient Back Glow */}
            <RadialGradient id="heroBackGlow" cx="50%" cy="46%" r="50%">
              <Stop offset="0%" stopColor="#C084FC" stopOpacity="0.55" />
              <Stop offset="40%" stopColor="#818CF8" stopOpacity="0.35" />
              <Stop offset="75%" stopColor="#38BDF8" stopOpacity="0.15" />
              <Stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
            </RadialGradient>

            {/* Glass Caustic Bottom Ring Gradient */}
            <LinearGradient id="glassCausticGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
              <Stop offset="30%" stopColor="#38BDF8" stopOpacity="0.75" />
              <Stop offset="70%" stopColor="#A855F7" stopOpacity="0.5" />
              <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.8" />
            </LinearGradient>

            {/* Bottom Ring Ambient Shadow */}
            <RadialGradient id="ringShadow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#6366F1" stopOpacity="0.35" />
              <Stop offset="100%" stopColor="#6366F1" stopOpacity="0" />
            </RadialGradient>

            {/* 3D Sphere Body Radial Gradient */}
            <RadialGradient id="sphereBodyGrad" cx="38%" cy="32%" r="68%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.98" />
              <Stop offset="18%" stopColor="#F472B6" stopOpacity="0.95" />
              <Stop offset="42%" stopColor="#C084FC" stopOpacity="0.92" />
              <Stop offset="68%" stopColor="#38BDF8" stopOpacity="0.9" />
              <Stop offset="88%" stopColor="#2563EB" stopOpacity="0.92" />
              <Stop offset="100%" stopColor="#1E1B4B" stopOpacity="0.98" />
            </RadialGradient>

            {/* Swirling Magenta Vortex Petal */}
            <LinearGradient id="swirlMagenta" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FB7185" stopOpacity="0.95" />
              <Stop offset="50%" stopColor="#E11D48" stopOpacity="0.88" />
              <Stop offset="100%" stopColor="#BE185D" stopOpacity="0.6" />
            </LinearGradient>

            {/* Swirling Cyan Vortex Petal */}
            <LinearGradient id="swirlCyan" x1="100%" y1="100%" x2="0%" y2="0%">
              <Stop offset="0%" stopColor="#00E5FF" stopOpacity="0.95" />
              <Stop offset="60%" stopColor="#0284C7" stopOpacity="0.85" />
              <Stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.4" />
            </LinearGradient>

            {/* Swirling Purple / Royal Ribbon */}
            <LinearGradient id="swirlPurple" x1="0%" y1="100%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#A855F7" stopOpacity="0.9" />
              <Stop offset="50%" stopColor="#7C3AED" stopOpacity="0.8" />
              <Stop offset="100%" stopColor="#4338CA" stopOpacity="0.3" />
            </LinearGradient>

            {/* Center Eye Radiant Light Flare Hotspot */}
            <RadialGradient id="coreFlare" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
              <Stop offset="28%" stopColor="#E0F2FE" stopOpacity="0.95" />
              <Stop offset="58%" stopColor="#38BDF8" stopOpacity="0.75" />
              <Stop offset="82%" stopColor="#C084FC" stopOpacity="0.35" />
              <Stop offset="100%" stopColor="#818CF8" stopOpacity="0" />
            </RadialGradient>

            {/* Top-Left Specular Glass Highlight */}
            <LinearGradient id="specularGlint" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
              <Stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.35" />
              <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </LinearGradient>
          </Defs>

          {/* 1. Ambient Background Halo */}
          <Circle cx="60" cy="54" r="50" fill="url(#heroBackGlow)" />

          {/* 2. Glass Caustic Ring Reflection beneath the orb */}
          <Ellipse cx="60" cy="94" rx="38" ry="7" fill="url(#ringShadow)" />
          <Ellipse
            cx="60"
            cy="92"
            rx="40"
            ry="7.5"
            fill="none"
            stroke="url(#glassCausticGrad)"
            strokeWidth="1.6"
          />

          {/* 3. Main 3D Sphere Body */}
          <Circle cx="60" cy="54" r="38" fill="url(#sphereBodyGrad)" />

          {/* 4. Swirling Organic Vortex Inside the Orb */}
          <G transform="translate(60, 54)">
            {/* Outer Magenta Swirl Wave */}
            <Path
              d="M 0 0 C -22 -32, 18 -42, 34 -24 C 44 -8, 36 22, 16 32 C -8 40, -36 26, -34 -2 C -32 -22, -14 -28, 0 0 Z"
              fill="url(#swirlMagenta)"
              opacity="0.82"
            />

            {/* Deep Royal Purple Inner Swirl */}
            <Path
              d="M 0 0 C 18 -26, 36 2, 28 22 C 20 38, -6 36, -24 24 C -36 12, -28 -14, 0 0 Z"
              fill="url(#swirlPurple)"
              opacity="0.78"
            />

            {/* Electric Cyan Swirling Ribbon Wave */}
            <Path
              d="M 0 0 C -16 12, -8 30, 10 26 C 26 22, 30 2, 16 -16 C 4 -28, -12 -18, 0 0 Z"
              fill="url(#swirlCyan)"
              opacity="0.9"
            />

            {/* Secondary Cyan Light Arc */}
            <Path
              d="M 0 0 C 12 -8, 22 4, 14 16 C 6 24, -4 18, 0 0 Z"
              fill="#00E5FF"
              opacity="0.85"
            />

            {/* Radiant White Core Flare */}
            <Circle cx="0" cy="0" r="16" fill="url(#coreFlare)" />
            <Circle cx="0" cy="0" r="6" fill="#FFFFFF" opacity="0.98" />
          </G>

          {/* 5. Top-Left Specular Surface Highlight (Glass curved reflection) */}
          <Path
            d="M 34 32 C 34 20, 48 18, 60 18 C 50 20, 38 26, 34 32 Z"
            fill="url(#specularGlint)"
          />
          <Ellipse cx="42" cy="28" rx="6" ry="3.5" fill="#FFFFFF" opacity="0.45" transform="rotate(-30 42 28)" />
        </Svg>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  animatedWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
