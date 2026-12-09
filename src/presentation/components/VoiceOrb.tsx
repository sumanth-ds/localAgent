import React from 'react';
import { KVoiceOrb, type KAssistantState } from './KVoiceOrb';
import type { ConversationStatus } from '../../types/voice';
import type { VoiceState } from '../../types/voiceSessionState';

interface VoiceOrbProps {
  status: ConversationStatus | VoiceState['status'];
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
  const mapStatusToState = (s: ConversationStatus | VoiceState['status']): KAssistantState => {
    const lower = (s || '').toLowerCase();
    switch (lower) {
      case 'listening':
      case 'transcribing':
      case 'interrupted':
      case 'wake_detected':
      case 'attention':
      case 'endpointing':
      case 'follow_up':
        return 'listening';
      case 'thinking':
      case 'executing_tool':
      case 'processing':
        return 'processing';
      case 'speaking':
        return 'speaking';
      case 'error':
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
