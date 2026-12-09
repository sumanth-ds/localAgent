import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path, Defs, LinearGradient, Stop } from 'react-native-svg';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import { DesignTokens } from '../../shared/theme';
import type { ConversationStatus } from '../../types/voice';

interface SiriAudioWaveRibbonProps {
  status: ConversationStatus | string;
}

export const SiriAudioWaveRibbon: React.FC<SiriAudioWaveRibbonProps> = ({ status }) => {
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth - 32, 380);
  const height = 90;
  const storeRms = useAudioVisualizerStore((s) => s.rmsLevel);

  const phaseRef = useRef(0);
  const [, setTick] = useState(0);

  const statusUpper = (status || '').toUpperCase();
  const isSpeaking = statusUpper === 'SPEAKING';
  const isListening = statusUpper === 'LISTENING' || statusUpper === 'ATTENTION' || statusUpper === 'INTERRUPTED';
  const isThinking = statusUpper === 'THINKING';
  const isEndpointing = statusUpper === 'ENDPOINTING';
  const isFollowUp = statusUpper === 'FOLLOW_UP';
  const isActive = isSpeaking || isListening || isThinking || isFollowUp || isEndpointing;

  let targetAmp = 10;
  if (isListening) {
    targetAmp = Math.min(38, Math.max(18, storeRms * 1.8));
  } else if (isSpeaking) {
    targetAmp = Math.min(32, Math.max(20, storeRms * 1.4));
  } else if (isEndpointing) {
    // Condensed ribbon effect (Google Voice "locking in" visual)
    targetAmp = 12;
  } else if (isThinking) {
    targetAmp = 16;
  } else if (isFollowUp) {
    // Subtle breathing glow (Google Voice follow-up window)
    targetAmp = 14;
  }

  const rmsScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(0.85);

  useEffect(() => {
    if (!isActive) {
      cancelAnimation(pulseOpacity);
      rmsScale.value = withTiming(1, { duration: 180 });
      pulseOpacity.value = withTiming(0.75, { duration: 180 });
      return;
    }

    const clampedRms = Math.max(0, Math.min(1, storeRms / 30));
    rmsScale.value = withSpring(1 + clampedRms * 0.14, {
      damping: 14,
      stiffness: 240,
      mass: 0.6,
    });
  }, [isActive, pulseOpacity, rmsScale, storeRms]);

  useEffect(() => {
    if (!isActive) return;
    pulseOpacity.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 900 }),
        withTiming(0.82, { duration: 900 })
      ),
      -1,
      false
    );
    return () => cancelAnimation(pulseOpacity);
  }, [isActive, pulseOpacity]);

  const ribbonAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: rmsScale.value }],
    opacity: pulseOpacity.value,
  }));

  useEffect(() => {
    // Do not burn the JS thread redrawing an invisible ribbon. When the voice
    // session is idle (or the user is on another tab) this component stays
    // static, and active animation is capped at ~30 fps to leave headroom for
    // speech recognition and local inference.
    if (!isActive) return;

    let animId = 0;
    let lastFrameAt = 0;
    const frameIntervalMs = 1000 / 30;
    const speed = isThinking ? 0.12 : isEndpointing ? 0.06 : 0.08;

    const animate = (now: number) => {
      if (now - lastFrameAt >= frameIntervalMs) {
        lastFrameAt = now;
        phaseRef.current += speed;
        setTick((t) => (t + 1) % 1000);
      }
      animId = requestAnimationFrame(animate);
    };
    animId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animId);
  }, [isActive, isThinking, isEndpointing]);

  const generateWavePath = (
    phaseOffset: number,
    freq: number,
    amp: number,
    centerOffsetY: number = 0
  ) => {
    const centerY = height / 2 + centerOffsetY;
    const points: string[] = [];
    const steps = 28;
    const stepSize = width / steps;

    for (let i = 0; i <= steps; i++) {
      const x = i * stepSize;
      // Envelope to taper at ends
      const envelope = Math.sin((i / steps) * Math.PI);
      const y =
        centerY +
        Math.sin((x * freq) / width + phaseRef.current + phaseOffset) *
          amp *
          envelope;
      if (i === 0) {
        points.push(`M ${x} ${y}`);
      } else {
        points.push(`L ${x} ${y}`);
      }
    }

    // Close the ribbon downwards for filled gradient ribbon
    for (let i = steps; i >= 0; i--) {
      const x = i * stepSize;
      const envelope = Math.sin((i / steps) * Math.PI);
      const y =
        centerY -
        Math.sin((x * freq * 1.2) / width + phaseRef.current + phaseOffset + 0.8) *
          (amp * 0.7) *
          envelope;
      points.push(`L ${x} ${y}`);
    }
    points.push('Z');
    return points.join(' ');
  };

  const path1 = generateWavePath(0, 14, targetAmp, -2);
  const path2 = generateWavePath(1.5, 18, targetAmp * 0.85, 2);
  const path3 = generateWavePath(3.2, 12, targetAmp * 0.95, 0);

  return (
    <Animated.View style={[styles.container, ribbonAnimatedStyle]}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Defs>
          <LinearGradient id="cyanBlue" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor={DesignTokens.waveform.cyan} stopOpacity="0" />
            <Stop offset="25%" stopColor={DesignTokens.waveform.cyan} stopOpacity="0.85" />
            <Stop offset="60%" stopColor={DesignTokens.waveform.blue} stopOpacity="0.9" />
            <Stop offset="85%" stopColor={DesignTokens.waveform.indigo} stopOpacity="0.8" />
            <Stop offset="100%" stopColor={DesignTokens.waveform.indigo} stopOpacity="0" />
          </LinearGradient>

          <LinearGradient id="magentaPink" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor={DesignTokens.waveform.pink} stopOpacity="0" />
            <Stop offset="20%" stopColor={DesignTokens.waveform.rose} stopOpacity="0.8" />
            <Stop offset="50%" stopColor={DesignTokens.waveform.pink} stopOpacity="0.95" />
            <Stop offset="80%" stopColor={DesignTokens.waveform.fuchsia} stopOpacity="0.85" />
            <Stop offset="100%" stopColor={DesignTokens.waveform.fuchsia} stopOpacity="0" />
          </LinearGradient>

          <LinearGradient id="violetTeal" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor={DesignTokens.waveform.cyanMuted} stopOpacity="0" />
            <Stop offset="30%" stopColor={DesignTokens.waveform.violet} stopOpacity="0.85" />
            <Stop offset="65%" stopColor={DesignTokens.waveform.purple} stopOpacity="0.9" />
            <Stop offset="85%" stopColor={DesignTokens.waveform.sky} stopOpacity="0.8" />
            <Stop offset="100%" stopColor={DesignTokens.waveform.sky} stopOpacity="0" />
          </LinearGradient>
        </Defs>

        {/* Layer 1: Cyan/Blue wave */}
        <Path d={path1} fill="url(#cyanBlue)" opacity={0.75} />

        {/* Layer 2: Magenta/Pink wave */}
        <Path d={path2} fill="url(#magentaPink)" opacity={0.7} />

        {/* Layer 3: Violet/Teal wave */}
        <Path d={path3} fill="url(#violetTeal)" opacity={0.85} />
      </Svg>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    height: 90,
  },
});
