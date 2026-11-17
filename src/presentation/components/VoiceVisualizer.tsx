/**
 * @deprecated Use KVoiceOrb or VoiceActivationButton instead (AUDIT-UI-004 / AUDIT-CODE-005).
 * Kept as a backwards-compatibility shim for legacy references.
 */
import React from 'react';
import { View, Image, StyleSheet } from 'react-native';

export type VoiceVisualizerState =
  | 'idle'
  | 'wakeDetected'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'interrupted'
  | 'error';

export interface VoiceVisualizerProps {
  state?: VoiceVisualizerState;
  audioLevel?: number;
  wakeWordEnabled?: boolean;
  size?: number;
}

export const VoiceVisualizer: React.FC<VoiceVisualizerProps> = ({ size = 220 }) => {
  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Image
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        source={require('../../../assets/assistant-icon.png')}
        style={{ width: size * 0.4, height: size * 0.4 }}
        resizeMode="contain"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
