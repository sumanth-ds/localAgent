import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../../shared/theme';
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
  const theme = useTheme();

  const isListening = status === 'listening';
  const isThinking = status === 'thinking';
  const isSpeaking = status === 'speaking';

  const statusColor = isSpeaking
    ? theme.accentSecondary
    : isThinking
    ? theme.accentWarning
    : isListening
    ? theme.accentPrimary
    : theme.textMuted;

  const statusLabel = isSpeaking
    ? 'Speaking'
    : isThinking
    ? 'Thinking…'
    : isListening
    ? 'Listening…'
    : status === 'interrupted'
    ? 'Interrupted'
    : 'Tap orb to talk';

  const handlePress = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
    onPress();
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.orbTouchable}
        onPress={handlePress}
        activeOpacity={0.9}
        accessibilityRole="button"
        accessibilityLabel={
          isListening
            ? 'Stop listening'
            : isSpeaking || isThinking
            ? 'Tap to interrupt'
            : 'Start voice conversation'
        }
      >
        {/* Soft Ambient Halo Aura */}
        <View
          style={[
            styles.ambientAura,
            {
              backgroundColor: statusColor,
              opacity: isListening ? 0.18 : isSpeaking ? 0.15 : isThinking ? 0.12 : 0.05,
              transform: [{ scale: isListening || isSpeaking ? 1.25 : 1 }],
            },
          ]}
        />
        <VoiceOrb status={status} wakeWordEnabled={false} size={size} isStatic={false} />
      </TouchableOpacity>

      {/* Status Badge with Live Pulsing Dot */}
      <View
        style={[
          styles.statusPill,
          {
            backgroundColor: theme.isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)',
            borderColor: theme.isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)',
          },
        ]}
      >
        <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
        <Text style={[styles.statusLabelText, { color: theme.textPrimary }]}>
          {statusLabel}
        </Text>
        {isThinking && (
          <ActivityIndicator
            size="small"
            color={theme.accentWarning}
            style={{ marginLeft: 6, transform: [{ scale: 0.75 }] }}
          />
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  orbTouchable: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  ambientAura: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  statusLabelText: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});
