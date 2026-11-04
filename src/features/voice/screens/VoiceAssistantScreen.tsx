/**
 * @file VoiceAssistantScreen.tsx
 * @description Primary voice assistant interface for Kyvanta.
 * Provides push-to-activate speech recognition, dynamic waveforms,
 * partial/final transcripts, and access to speech settings and offline model management.
 */

import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView } from 'react-native';
import { useTheme } from '../../../constants/DesignTokens';
import { useVoiceSessionStore } from '../../../state/useVoiceSessionStore';
import { useSpeechPreferencesStore } from '../../../state/useSpeechPreferencesStore';
import { VoiceActivationButton } from '../components/VoiceActivationButton';
import { VoiceStatusView } from '../components/VoiceStatusView';
import { TranscriptView } from '../components/TranscriptView';
import { ConversationController } from '../conversation/ConversationController';

interface VoiceAssistantScreenProps {
  onOpenSettings?: () => void;
  onOpenModelManager?: () => void;
}

export const VoiceAssistantScreen: React.FC<VoiceAssistantScreenProps> = ({
  onOpenSettings,
  onOpenModelManager,
}) => {
  const theme = useTheme();
  const { status, partialTranscript, streamingResponse, error } = useVoiceSessionStore();
  const { preferences } = useSpeechPreferencesStore();

  const controllerRef = useRef<ConversationController | null>(null);
  const [activeText, setActiveText] = useState('');

  useEffect(() => {
    controllerRef.current = new ConversationController();
    controllerRef.current.setMultiTurn(true);
    return () => {
      controllerRef.current?.destroy();
    };
  }, []);

  useEffect(() => {
    if (partialTranscript) {
      setActiveText(partialTranscript);
    } else if (streamingResponse) {
      setActiveText(streamingResponse);
    } else {
      setActiveText('');
    }
  }, [partialTranscript, streamingResponse]);

  const handleActivationPress = async () => {
    if (status === 'LISTENING') {
      await controllerRef.current?.stop();
    } else if (status === 'SPEAKING' || status === 'THINKING') {
      await controllerRef.current?.cancel();
    } else {
      await controllerRef.current?.activate();
    }
  };

  const buttonStatus =
    status === 'LISTENING' || status === 'INTERRUPTED' || status === 'COOLDOWN'
      ? 'LISTENING'
      : status === 'THINKING' || status === 'TRANSCRIBING'
      ? 'PROCESSING'
      : status === 'SPEAKING'
      ? 'SPEAKING'
      : status === 'ERROR'
      ? 'ERROR'
      : 'IDLE';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <View style={styles.engineBadgeContainer}>
          <Text style={[styles.engineBadgeText, { color: theme.textSecondary }]}>
            Engine: {preferences.enginePreference.toUpperCase()} ({preferences.language})
          </Text>
        </View>
        <View style={styles.topActions}>
          {onOpenModelManager && (
            <TouchableOpacity
              onPress={onOpenModelManager}
              style={[styles.iconButton, { borderColor: theme.border }]}
              accessibilityLabel="Open Model Manager"
            >
              <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>Models</Text>
            </TouchableOpacity>
          )}
          {onOpenSettings && (
            <TouchableOpacity
              onPress={onOpenSettings}
              style={[styles.iconButton, { borderColor: theme.border, marginLeft: 8 }]}
              accessibilityLabel="Open Speech Settings"
            >
              <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>Settings</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Center Transcript Area */}
      <View style={styles.contentArea}>
        <VoiceStatusView
          status={status}
          partialTranscript={partialTranscript}
          engineId={preferences.enginePreference === 'sherpa-onnx' ? 'sherpa-onnx' : 'android'}
        />

        <View style={styles.transcriptContainer}>
          <TranscriptView
            partialText={partialTranscript}
            finalText={streamingResponse}
            isActive={status !== 'IDLE'}
          />
          {error ? (
            <Text style={[styles.errorText, { color: theme.accentDanger }]}>{error}</Text>
          ) : null}
        </View>
      </View>

      {/* Bottom Push-to-Activate Button */}
      <View style={styles.bottomControls}>
        <VoiceActivationButton
          status={buttonStatus}
          onPress={handleActivationPress}
          size={84}
        />
        <Text style={[styles.hintText, { color: theme.textSecondary }]}>
          {status === 'LISTENING'
            ? 'Listening... Tap to process'
            : status === 'SPEAKING'
            ? 'Tap to interrupt'
            : 'Tap microphone to speak'}
        </Text>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  engineBadgeContainer: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(128, 128, 128, 0.1)',
  },
  engineBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  contentArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  transcriptContainer: {
    marginTop: 24,
    minHeight: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    marginTop: 12,
    fontSize: 14,
    textAlign: 'center',
  },
  bottomControls: {
    alignItems: 'center',
    paddingBottom: 36,
  },
  hintText: {
    marginTop: 14,
    fontSize: 13,
  },
});
