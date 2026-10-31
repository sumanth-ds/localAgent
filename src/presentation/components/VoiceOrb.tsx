import React from 'react';
import { VoiceVisualizer, type VoiceVisualizerState } from './VoiceVisualizer';
import type { ConversationStatus } from '../../types/voice';

interface VoiceOrbProps {
  status: ConversationStatus;
  rmsLevel?: number;
  wakeWordEnabled?: boolean;
}

export const VoiceOrb: React.FC<VoiceOrbProps> = ({
  status,
  rmsLevel,
  wakeWordEnabled = true,
}) => {
  const mapStatusToState = (s: ConversationStatus): VoiceVisualizerState => {
    switch (s) {
      case 'WAKE_DETECTED':
        return 'wakeDetected';
      case 'LISTENING':
      case 'TRANSCRIBING':
        return 'listening';
      case 'THINKING':
      case 'EXECUTING_TOOL':
        return 'processing';
      case 'SPEAKING':
        return 'speaking';
      case 'INTERRUPTED':
        return 'interrupted';
      case 'ERROR':
        return 'error';
      default:
        return 'idle';
    }
  };

  return (
    <VoiceVisualizer
      state={mapStatusToState(status)}
      audioLevel={rmsLevel}
      wakeWordEnabled={wakeWordEnabled}
    />
  );
};
