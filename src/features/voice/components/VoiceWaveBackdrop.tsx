import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import Svg, { Path, Defs, LinearGradient, Stop } from 'react-native-svg';
import { DesignTokens } from '../../../shared/theme';
import { useAudioVisualizerStore } from '../../../state/useAudioVisualizerStore';

export interface VoiceWaveBackdropProps {
  isActive?: boolean;
  isListening?: boolean;
  isSpeaking?: boolean;
  isThinking?: boolean;
}

/**
 * Soft, full-width translucent horizontal wave ribbons flowing behind the
 * central VoiceOrb, matching the atmospheric light-blue/violet wave backdrop.
 */
export const VoiceWaveBackdrop: React.FC<VoiceWaveBackdropProps> = ({
  isActive = false,
  isListening = false,
  isSpeaking = false,
  isThinking = false,
}) => {
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.max(windowWidth, 320);
  const height = 220;
  const storeRms = useAudioVisualizerStore((s) => s.rmsLevel);

  const phaseRef = useRef(0.4);
  const [, setTick] = useState(0);

  const palette = DesignTokens.orb.palette;

  useEffect(() => {
    if (!isActive) return;

    let animId = 0;
    let lastFrameAt = 0;
    const frameIntervalMs = 1000 / 30;
    const speed = isThinking ? 0.09 : isSpeaking ? 0.075 : 0.06;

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
  }, [isActive, isThinking, isSpeaking]);

  const baseAmp = isListening
    ? Math.min(54, Math.max(30, 28 + storeRms * 26))
    : isSpeaking
      ? Math.min(50, Math.max(28, 26 + storeRms * 22))
      : isThinking
        ? 34
        : 28;

  const buildRibbonPath = (
    phaseOffset: number,
    cycles: number,
    ampTop: number,
    ampBottom: number,
    yShift: number
  ) => {
    const centerY = height / 2 + yShift;
    const steps = 32;
    const stepSize = width / steps;
    const points: string[] = [];

    for (let i = 0; i <= steps; i++) {
      const x = i * stepSize;
      const t = i / steps;
      // Smoothly swell around the left/right flanks of the central orb
      const envelope = 0.35 + 0.65 * Math.sin(t * Math.PI);
      const y =
        centerY -
        Math.sin(t * Math.PI * cycles + phaseRef.current + phaseOffset) *
          ampTop *
          envelope -
        ampTop * 0.35 * envelope;
      points.push(i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : `L ${x.toFixed(1)} ${y.toFixed(1)}`);
    }

    for (let i = steps; i >= 0; i--) {
      const x = i * stepSize;
      const t = i / steps;
      const envelope = 0.35 + 0.65 * Math.sin(t * Math.PI);
      const y =
        centerY +
        Math.sin(t * Math.PI * (cycles * 0.9) + phaseRef.current + phaseOffset + 1.1) *
          ampBottom *
          envelope +
        ampBottom * 0.4 * envelope;
      points.push(`L ${x.toFixed(1)} ${y.toFixed(1)}`);
    }

    points.push('Z');
    return points.join(' ');
  };

  const upperWave = buildRibbonPath(0, 2.2, baseAmp, baseAmp * 0.75, -8);
  const middleWave = buildRibbonPath(1.4, 1.8, baseAmp * 0.85, baseAmp * 0.95, 4);
  const lowerWave = buildRibbonPath(2.7, 2.5, baseAmp * 0.65, baseAmp * 0.8, 12);

  return (
    <View style={[styles.container, { width, height }]} pointerEvents="none">
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Defs>
          <LinearGradient id="waveCyan" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor={palette.cyan} stopOpacity="0.18" />
            <Stop offset="25%" stopColor={palette.blueLight} stopOpacity="0.45" />
            <Stop offset="50%" stopColor={DesignTokens.colors.white} stopOpacity="0.55" />
            <Stop offset="75%" stopColor={palette.cyan} stopOpacity="0.42" />
            <Stop offset="100%" stopColor={palette.blueMid} stopOpacity="0.15" />
          </LinearGradient>

          <LinearGradient id="waveViolet" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor={palette.bluePale} stopOpacity="0.12" />
            <Stop offset="30%" stopColor={palette.purpleSoft} stopOpacity="0.32" />
            <Stop offset="55%" stopColor={palette.indigoGlow} stopOpacity="0.38" />
            <Stop offset="80%" stopColor={palette.blueLight} stopOpacity="0.3" />
            <Stop offset="100%" stopColor={palette.cyan} stopOpacity="0.12" />
          </LinearGradient>

          <LinearGradient id="waveSky" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor={palette.cyan} stopOpacity="0.1" />
            <Stop offset="35%" stopColor={palette.blueMid} stopOpacity="0.32" />
            <Stop offset="65%" stopColor={palette.bluePale} stopOpacity="0.4" />
            <Stop offset="100%" stopColor={palette.blueLight} stopOpacity="0.14" />
          </LinearGradient>
        </Defs>

        <Path d={upperWave} fill="url(#waveCyan)" />
        <Path d={middleWave} fill="url(#waveViolet)" />
        <Path d={lowerWave} fill="url(#waveSky)" />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
