import React from 'react';
import { KVoiceOrb, type KAssistantState } from './KVoiceOrb';
import type { ConversationStatus } from '../../types/voice';

interface VoiceOrbProps {
  status: ConversationStatus;
  rmsLevel?: number;
  wakeWordEnabled?: boolean;
  size?: number;
  isStatic?: boolean;
}

export const VoiceOrb: React.FC<VoiceOrbProps> = ({
  status,
  rmsLevel,
  size = 106,
  isStatic = false,
}) => {
  const mapStatusToState = (s: ConversationStatus): KAssistantState => {
    switch (s) {
      case 'WAKE_DETECTED':
      case 'LISTENING':
      case 'TRANSCRIBING':
      case 'INTERRUPTED':
        return 'listening';
      case 'THINKING':
      case 'EXECUTING_TOOL':
        return 'processing';
      case 'SPEAKING':
        return 'speaking';
      case 'ERROR':
        return 'error';
      default:
        return 'idle';
    }
  };

  return (
    <KVoiceOrb
      state={mapStatusToState(status)}
      audioLevel={rmsLevel}
      size={size}
      isStatic={isStatic}
    />
  );
};
