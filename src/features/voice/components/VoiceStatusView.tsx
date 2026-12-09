import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../shared/theme';
import type { ConversationStatus } from '../../../types/voice';
import { ListeningIndicator } from './ListeningIndicator';

interface VoiceStatusViewProps {
  status: ConversationStatus;
  partialTranscript: string;
  engineId?: 'android' | 'sherpa-onnx';
}

const STATUS_LABELS: Partial<Record<ConversationStatus, string>> = {
  IDLE: '',
  ALWAYS_ON: 'Always-on',
  WAKE_CANDIDATE: 'Waking…',
  VERIFYING: 'Verifying…',
  WAKE_DETECTED: 'Wake detected',
  LISTENING: 'Listening…',
  TRANSCRIBING: 'Processing…',
  THINKING: 'Thinking…',
  EXECUTING_TOOL: 'Working…',
  SPEAKING: 'Speaking…',
  INTERRUPTED: 'Interrupted',
  COOLDOWN: '',
  ERROR: 'Error',
};

const ENGINE_LABELS: Record<string, string> = {
  android: 'Android',
  'sherpa-onnx': 'Local (Offline)',
};

export const VoiceStatusView: React.FC<VoiceStatusViewProps> = ({
  status,
  partialTranscript,
  engineId,
}) => {
  const theme = useTheme();

  const label = STATUS_LABELS[status] ?? '';
  const isListening = status === 'LISTENING';
  const engineLabel = engineId ? ENGINE_LABELS[engineId] : null;

  const labelColor =
    status === 'ERROR'
      ? theme.accentDanger
      : status === 'LISTENING'
      ? theme.accentSecondary
      : status === 'SPEAKING'
      ? theme.accentPrimary
      : status === 'THINKING' || status === 'TRANSCRIBING'
      ? theme.accentWarning
      : theme.textSecondary;

  if (!label && !isListening && !partialTranscript && !engineLabel) {
    return null;
  }

  return (
    <View style={styles.container}>
      {engineLabel ? (
        <View
          style={[
            styles.engineBadge,
            { backgroundColor: theme.activeTabBg, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.engineText, { color: theme.textMuted }]}>
            {engineLabel}
          </Text>
        </View>
      ) : null}

      {label ? (
        <Text style={[styles.statusLabel, { color: labelColor }]}>
          {label}
        </Text>
      ) : null}

      {isListening ? (
        <ListeningIndicator isListening={isListening} />
      ) : null}

      {partialTranscript && status === 'TRANSCRIBING' ? (
        <Text
          style={[styles.partialTranscript, { color: theme.textSecondary }]}
          numberOfLines={2}
        >
          {partialTranscript}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  engineBadge: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  engineText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  statusLabel: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  partialTranscript: {
    fontSize: 13,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingHorizontal: 16,
    lineHeight: 18,
  },
});
