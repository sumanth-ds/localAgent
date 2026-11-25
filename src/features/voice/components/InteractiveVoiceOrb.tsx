import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { spacing } from '../../../shared/theme';
import { VoiceOrb } from '../../../presentation/components/VoiceOrb';
import type { ConversationStatus } from '../../../types/voice';
import type { VoiceState } from '../../../types/voiceSessionState';

export interface InteractiveVoiceOrbProps {
  status: ConversationStatus | VoiceState['status'];
  onPress: () => void;
  size?: number;
}

export const InteractiveVoiceOrb: React.FC<InteractiveVoiceOrbProps> = ({
  status,
  onPress,
  size = 118,
}) => {
  const normalizedStatus = String(status || '').toLowerCase();
  const isListening =
    normalizedStatus === 'listening' ||
    normalizedStatus === 'attention' ||
    normalizedStatus === 'endpointing' ||
    normalizedStatus === 'follow_up' ||
    normalizedStatus === 'interrupted';
  const isThinking = normalizedStatus === 'thinking';
  const isSpeaking = normalizedStatus === 'speaking';
  const isError = normalizedStatus === 'error';
  const accessibilityLabel =
    isSpeaking || isThinking
      ? 'Interrupt assistant response'
      : isListening
        ? 'Stop listening'
        : isError
          ? 'Retry voice assistant'
          : 'Start voice conversation';
  const accessibilityHint =
    isSpeaking || isThinking
      ? 'Stops the current response.'
      : isListening
        ? 'Stops the microphone session.'
        : 'Starts a voice conversation.';

  return (
    <TouchableOpacity
      style={styles.orbTouchable}
      onPress={onPress}
      activeOpacity={0.92}
      hitSlop={{ top: spacing.md, bottom: spacing.md, left: spacing.md, right: spacing.md }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
    >
      <VoiceOrb status={status} wakeWordEnabled={false} size={size} isStatic={false} />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  orbTouchable: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 48,
    minHeight: 48,
  },
});
