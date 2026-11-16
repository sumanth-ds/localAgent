/**
 * @file VoiceAssistantScreen.tsx
 * @description Primary voice assistant interface for Kyvanta.
 * Provides push-to-activate speech recognition, dynamic waveforms,
 * partial/final transcripts, and access to speech settings and offline model management.
 *
 * Icon style: Matches the reference blended icon — 3D glass-blue orb with
 * always-visible orbital ring, flanking waveform bars, concentric background rings,
 * and a soft aura glow that blends seamlessly with the light UI.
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
import { KVoiceOrb } from '../../../presentation/components/KVoiceOrb';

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

  // Map buttonStatus → KVoiceOrb KAssistantState
  const orbState =
    buttonStatus === 'LISTENING'
      ? 'listening'
      : buttonStatus === 'PROCESSING'
      ? 'processing'
      : buttonStatus === 'SPEAKING'
      ? 'speaking'
      : buttonStatus === 'ERROR'
      ? 'error'
      : 'idle';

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

      {/* Center — blended KVoiceOrb hero icon (reference image style) */}
      <View style={styles.contentArea}>
        {/* Hero Orb — tappable, full animated with orbital + waveform bars */}
        <TouchableOpacity
          onPress={handleActivationPress}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={
            status === 'LISTENING'
              ? 'Listening — tap to stop'
              : status === 'SPEAKING'
              ? 'Tap to interrupt'
              : 'Tap to activate voice assistant'
          }
          style={styles.orbTouchable}
        >
          <KVoiceOrb size={110} state={orbState} isStatic={false} />
        </TouchableOpacity>

        {/* Status label beneath the orb */}
        <Text style={[styles.hintText, { color: theme.textSecondary }]}>
          {status === 'LISTENING'
            ? 'Listening… tap to stop'
            : status === 'SPEAKING'
            ? 'Tap to interrupt'
            : status === 'THINKING' || status === 'TRANSCRIBING'
            ? 'Processing…'
            : 'Tap orb to speak'}
        </Text>

        {/* Status view (small chip) */}
        <VoiceStatusView
          status={status}
          partialTranscript={partialTranscript}
          engineId={preferences.enginePreference === 'sherpa-onnx' ? 'sherpa-onnx' : 'android'}
        />

        {/* Transcript */}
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
  orbTouchable: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  hintText: {
    marginTop: 16,
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    letterSpacing: 0.1,
  },
  transcriptContainer: {
    marginTop: 24,
    minHeight: 120,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  errorText: {
    marginTop: 12,
    fontSize: 14,
    textAlign: 'center',
  },
});
