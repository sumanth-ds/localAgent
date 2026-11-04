import React, { useRef, useEffect } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, DesignTokens } from '../../../shared/theme';
import { SiriAudioWaveRibbon } from '../../../presentation/components/SiriAudioWaveRibbon';
import { AgentActionCard } from '../../../presentation/components/AgentActionCard';
import { UndoSnackbar } from '../../../shared/ui/Feedback/UndoSnackbar';
import { InteractiveVoiceOrb } from '../components/InteractiveVoiceOrb';
import { LiveTranscriptionCard } from '../components/LiveTranscriptionCard';
import { useVoiceAssistant, type UseVoiceAssistantOptions } from '../hooks/useVoiceAssistant';
import { useVoiceActionHandler } from '../hooks/useVoiceActionHandler';

export interface HomeScreenProps extends UseVoiceAssistantOptions {
  wakeInvocationKey?: number;
  wakeDetectorActive?: boolean;
  onArmWakeDetector?: () => Promise<boolean>;
  onPauseWakeDetector?: () => Promise<void>;
  onTabChange?: (tab: 'chat' | 'voice' | 'settings') => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  active = true,
  assistantInvocationKey = 0,
  assistantTranscript = '',
  onAssistantInvocationHandled,
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const responseScrollRef = useRef<any>(null);

  const {
    controller,
    voiceState,
    streamingResponse,
    currentSpokenSentence,
    toggleMic,
  } = useVoiceAssistant({
    active,
    assistantInvocationKey,
    assistantTranscript,
    onAssistantInvocationHandled,
  });

  const {
    activeAction,
    undoVisible,
    undoMessage,
    confirmAction,
    dismissAction,
    dismissUndo,
  } = useVoiceActionHandler();

  // Extract the single sentence currently being spoken by the LLM
  const getActiveSpokenSentence = (): string => {
    if (currentSpokenSentence && currentSpokenSentence.trim().length > 0) {
      return currentSpokenSentence.trim();
    }
    if (voiceState.status === 'speaking' && voiceState.responseText) {
      const firstSentence = voiceState.responseText.split(/(?<=[.?!])\s+/)[0];
      return firstSentence || voiceState.responseText;
    }
    return '';
  };

  const activeSpokenSentence = getActiveSpokenSentence();

  useEffect(() => {
    if (streamingResponse || currentSpokenSentence) {
      responseScrollRef.current?.scrollToEnd({ animated: true });
    }
  }, [streamingResponse, currentSpokenSentence]);

  const isListening = voiceState.status === 'listening';
  const isSpeaking = voiceState.status === 'speaking';

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView
        ref={responseScrollRef}
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top > 0 ? insets.top + 20 : 32,
            paddingBottom: insets.bottom > 0 ? insets.bottom + 20 : 32,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Modular Interactive Voice Orb Centerpiece */}
        <InteractiveVoiceOrb
          status={voiceState.status}
          onPress={toggleMic}
          size={118}
        />

        {/* 2. Siri Audio Wave Ribbon (Fluids dynamically with mic & speech audio) */}
        {isListening || isSpeaking ? (
          <View style={styles.waveRibbonWrapper}>
            <SiriAudioWaveRibbon status={voiceState.status} />
          </View>
        ) : (
          <View style={styles.waveRibbonSpacer} />
        )}

        {/* 3. Modular Live Transcription & Single Spoken Sentence Display */}
        <LiveTranscriptionCard
          status={voiceState.status}
          userTranscript={
            voiceState.status === 'listening' || voiceState.status === 'thinking'
              ? voiceState.transcript
              : ''
          }
          spokenSentence={activeSpokenSentence}
          errorMessage={voiceState.status === 'error' ? voiceState.message : undefined}
          onRetry={() => void controller.retry()}
        />

        {/* 4. Active Tool Confirmation Card */}
        {activeAction && activeAction.state === 'CONFIRMATION_REQUIRED' && (
          <View style={styles.actionCardContainer}>
            <AgentActionCard
              action={activeAction}
              onConfirm={confirmAction}
              onCancel={dismissAction}
            />
          </View>
        )}
      </ScrollView>

      {/* Undo Action Snackbar */}
      <UndoSnackbar
        visible={undoVisible}
        message={undoMessage}
        onUndo={() => {}}
        onDismiss={dismissUndo}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: DesignTokens.spacing.lg,
  },
  waveRibbonWrapper: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
  },
  waveRibbonSpacer: {
    height: 36,
  },
  actionCardContainer: {
    width: '100%',
    marginVertical: DesignTokens.spacing.md,
  },
});
