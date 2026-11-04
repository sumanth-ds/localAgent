import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  StatusBar,
  BackHandler,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  ActivityIndicator,
  AppState,
} from 'react-native';
import { VoiceOrb } from '../components/VoiceOrb';
import { UndoSnackbar } from '../components/UndoSnackbar';
import { AppIcon } from '../components/AppIcon';
import { AgentActionCard } from '../components/AgentActionCard';
import { SiriAudioWaveRibbon } from '../components/SiriAudioWaveRibbon';
import { useAgentActionStore } from '../../state/useAgentActionStore';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { useConversationStore } from '../../state/useConversationStore';
import { useSettingsStore } from '../../state/useSettingsStore';
import { usePrivacyAuditStore } from '../../state/usePrivacyAuditStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { NativeSpeechEngine } from '../../engine/voice/NativeSpeechEngine';
import { VoiceSessionController } from '../../engine/voice/VoiceSessionController';
import { statePresentation, type VoiceState } from '../../types/voiceSessionState';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';
import { useSpeechPreferencesStore } from '../../state/useSpeechPreferencesStore';
import { SpeechSettingsScreen } from '../../features/voice/screens/SpeechSettingsScreen';
import { ModelManagerScreen } from '../../features/voice/screens/ModelManagerScreen';
import * as Haptics from 'expo-haptics';

const orchestrator = new AIOrchestrator();

export const HomeScreen: React.FC<{
  active?: boolean;
  assistantInvocationKey?: number;
  assistantTranscript?: string;
  onAssistantInvocationHandled?: () => void;
  wakeInvocationKey?: number;
  wakeDetectorActive?: boolean;
  onArmWakeDetector?: () => Promise<boolean>;
  onPauseWakeDetector?: () => Promise<void>;
  onTabChange?: (tab: 'chat' | 'voice' | 'settings') => void;
}> = ({
  active = true,
  assistantInvocationKey = 0,
  assistantTranscript = '',
  onAssistantInvocationHandled,
  wakeInvocationKey = 0,
  wakeDetectorActive = false,
  onArmWakeDetector,
  onPauseWakeDetector,
  onTabChange,
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const statusBarHeight = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 38) : insets.top;

  const status = useVoiceSessionStore((s) => s.status);
  // While tab is off-screen, skip streaming updates to conserve render resources
  const streamingResponse = useVoiceSessionStore((s) => (active ? s.streamingResponse : ''));
  const currentSpokenSentence = useVoiceSessionStore((s) => (active ? s.currentSpokenSentence : ''));
  const error = useVoiceSessionStore((s) => s.error);
  const responseScrollRef = useRef<any>(null);

  useEffect(() => {
    if (streamingResponse || currentSpokenSentence) {
      responseScrollRef.current?.scrollToEnd({ animated: true });
    }
  }, [streamingResponse, currentSpokenSentence]);

  const activeAction = useAgentActionStore((s) => s.activeAction);
  const executePendingAction = useAgentActionStore((s) => s.executePendingAction);
  const cancelPendingAction = useAgentActionStore((s) => s.cancelPendingAction);


  const [undoVisible, setUndoVisible] = useState(false);
  const [undoMessage, setUndoMessage] = useState('');
  const [bargeListening, setBargeListening] = useState(false);
  const [showSpeechSettings, setShowSpeechSettings] = useState(false);
  const [showModelManager, setShowModelManager] = useState(false);
  const preferences = useSpeechPreferencesStore((s) => s.preferences);

  const voiceState = useVoiceSessionStore((s) => s.voiceState);
  const presentation = statePresentation[voiceState.status];
  const controller = useMemo(() => VoiceSessionController.getInstance(), []);

  // Connect AIOrchestrator to the authoritative VoiceSessionController
  useEffect(() => {
    controller.setUtteranceProcessor(async (userUtterance: string) => {
      usePrivacyAuditStore.getState().logEvent(
        'VOICE_SESSION',
        `User speech transcribed locally: "${userUtterance}"`,
        'Local Speech-to-Text'
      );
      useConversationStore.getState().addMessage({ sender: 'user', text: userUtterance });
      const reply = await orchestrator.processUtterance(userUtterance, false, false);
      if (reply && !reply.startsWith('Error:')) {
        useConversationStore.getState().addMessage({ sender: 'assistant', text: reply });
      }
      return reply;
    });
  }, [controller]);

  // Recover voice session when returning from background / external apps
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && active) {
        const current = controller.getState();
        const targetLanguage = preferences.language || useSettingsStore.getState().config.speechRecognitionLanguage || undefined;
        if (current.status === 'listening') {
          // Re-arm native speech recognition capture if Android paused it while backgrounded
          void controller.startSession(true, targetLanguage);
        } else if (current.status === 'speaking' || current.status === 'thinking') {
          // If action execution (e.g. opening an external app) concluded while in background, return cleanly to listening
          controller.dispatch({ type: 'MICROPHONE_READY' });
          void controller.startSession(true, targetLanguage);
        }
      }
    });
    return () => sub.remove();
  }, [active, controller, preferences.language]);

  // Stop session whenever navigating away from Voice Mode
  useEffect(() => {
    if (!active && voiceState.status !== 'idle') {
      void controller.endSession();
    }
  }, [active, controller, voiceState.status]);

  // Handle Android hardware back press
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeAction) {
        cancelPendingAction();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeAction, cancelPendingAction]);

  // Handle digital assistant system invocation
  useEffect(() => {
    if (!assistantInvocationKey) return;
    if (assistantTranscript.trim()) {
      const utterance = assistantTranscript.trim();
      useConversationStore.getState().addMessage({ sender: 'user', text: utterance });
      void controller.handleFinalTranscript(utterance);
      onAssistantInvocationHandled?.();
      return;
    }
    const targetLanguage = preferences.language || useSettingsStore.getState().config.speechRecognitionLanguage || undefined;
    void controller.startSession(true, targetLanguage);
    onAssistantInvocationHandled?.();
  }, [assistantInvocationKey, assistantTranscript, onAssistantInvocationHandled, controller, preferences.language]);

  const handleMicToggle = useCallback(async () => {
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}

    if (voiceState.status === 'listening' || voiceState.status === 'follow_up') {
      await controller.endSession();
    } else if (voiceState.status === 'speaking' || voiceState.status === 'thinking') {
      await controller.interruptAssistant('user_action');
    } else if (voiceState.status === 'error') {
      await controller.retry();
    } else {
      const targetLanguage = preferences.language || useSettingsStore.getState().config.speechRecognitionLanguage || undefined;
      await controller.startSession(true, targetLanguage);
    }
  }, [voiceState.status, controller, preferences.language]);

  const handleUndo = useCallback(() => {
    setUndoVisible(false);
  }, []);

  const handleDismissUndo = useCallback(() => {
    setUndoVisible(false);
  }, []);

  const getVoiceSubtitle = () => presentation.label;

  if (showSpeechSettings) {
    return (
      <SpeechSettingsScreen
        onBack={() => setShowSpeechSettings(false)}
        onOpenModelManager={() => {
          setShowSpeechSettings(false);
          setShowModelManager(true);
        }}
      />
    );
  }

  if (showModelManager) {
    return <ModelManagerScreen onBack={() => setShowModelManager(false)} />;
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      {/* Top Header Bar */}
      <View
        style={[
          styles.topHeaderBar,
          {
            paddingTop: Platform.OS === 'android' ? DesignTokens.spacing.md : DesignTokens.spacing.sm,
            backgroundColor: theme.background,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
        ]}
      >
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => {
            void controller.endSession();
            onTabChange?.('chat');
          }}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Back to chat"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <AppIcon name="arrow-left" size={22} color={theme.textPrimary} strokeWidth={2.2} />
        </TouchableOpacity>

        {/* Engine and Mode Pill Header Action */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: DesignTokens.spacing.sm }}>
          <TouchableOpacity
            style={[
              styles.speechEnginePill,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
            onPress={() => setShowSpeechSettings(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Configure speech engine"
          >
            <AppIcon
              name={preferences.offlineOnly || preferences.enginePreference === 'sherpa-onnx' ? 'shield' : 'mic'}
              size={12}
              color={preferences.enginePreference === 'sherpa-onnx' ? theme.accentSecondary : theme.accentPrimary}
            />
            <Text
              style={[
                styles.speechEnginePillText,
                { color: theme.textPrimary },
              ]}
            >
              {preferences.enginePreference === 'sherpa-onnx'
                ? 'Sherpa'
                : preferences.enginePreference === 'android'
                ? 'Android'
                : 'Auto'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.speechSettingsBtn,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
            onPress={() => setShowSpeechSettings(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Speech recognition settings"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <AppIcon name="sliders" size={17} color={theme.textPrimary} strokeWidth={2} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        ref={responseScrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Main Voice Interactive Area */}
        <View style={styles.heroSection}>
          <TouchableOpacity
            style={styles.orbContainer}
            onPress={handleMicToggle}
            activeOpacity={0.88}
            accessibilityLabel={
              voiceState.status === 'listening'
                ? 'Stop listening'
                : voiceState.status === 'speaking' || voiceState.status === 'thinking'
                ? 'Tap to interrupt'
                : 'Start talking'
            }
          >
            <VoiceOrb status={voiceState.status} wakeWordEnabled={false} size={84} isStatic={false} />
          </TouchableOpacity>

          <Text style={[styles.heroTitle, { color: theme.textPrimary }]}>
            Voice Assistant
          </Text>

          <Text style={[styles.heroSubtitle, { color: theme.textSecondary }]}>
            {presentation.label}
          </Text>

          {/* Thinking Indicator */}
          {voiceState.status === 'thinking' && (
            <View style={styles.statusContainer}>
              <ActivityIndicator size="small" color={theme.accentWarning} style={{ marginRight: DesignTokens.spacing.sm }} />
              <Text style={[styles.statusText, { color: theme.accentWarning }]}>
                Thinking…
              </Text>
            </View>
          )}

          {/* Interrupted Indicator */}
          {voiceState.status === 'interrupted' && (
            <View style={styles.statusContainer}>
              <Text style={[styles.statusText, { color: theme.accentPrimary }]}>
                Listening…
              </Text>
            </View>
          )}

          {/* Assistant Spoken Response */}
          {voiceState.status === 'speaking' && voiceState.responseText ? (
            <View style={styles.transcriptionContainer}>
              <Text
                style={[
                  styles.transcriptionText,
                  { color: theme.textPrimary },
                ]}
              >
                {voiceState.responseText}
              </Text>
            </View>
          ) : null}

          {/* User Live Spoken Speech */}
          {(voiceState.status === 'listening' || voiceState.status === 'thinking') &&
            voiceState.transcript &&
            voiceState.transcript !== 'Listening...' ? (
              <View style={styles.transcriptionContainer}>
                <Text style={[styles.transcriptionText, { color: theme.textPrimary }]}>
                  {voiceState.transcript}
                </Text>
              </View>
          ) : null}

          {/* Error Message with Recovery */}
          {voiceState.status === 'error' && (
            <View style={styles.errorContainer}>
              <Text style={[styles.errorText, { color: theme.accentDanger }]}>
                {voiceState.message}
              </Text>
              <TouchableOpacity
                onPress={() => void controller.retry()}
                style={styles.retryButton}
                accessibilityRole="button"
                accessibilityLabel="Retry voice action"
                activeOpacity={0.7}
              >
                <Text style={[styles.retryButtonText, { color: theme.accentPrimary }]}>
                  Tap to retry
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Real-time Agent Action Card */}
          {activeAction && (
            <View style={styles.voiceActionCardWrap}>
              <AgentActionCard
                action={activeAction}
                onConfirm={async () => {
                  await executePendingAction(activeAction.id);
                }}
                onCancel={() => {
                  cancelPendingAction(activeAction.id);
                }}
              />
            </View>
          )}
        </View>
      </ScrollView>

      {/* Fluid Siri Audio Wave Ribbon at bottom */}
      <TouchableOpacity
        style={styles.bottomWaveSection}
        onPress={handleMicToggle}
        activeOpacity={0.9}
        accessibilityLabel={status === 'LISTENING' ? 'Stop listening' : 'Start talking'}
      >
        <SiriAudioWaveRibbon status={voiceState.status || status} />
      </TouchableOpacity>

      <UndoSnackbar
        visible={undoVisible}
        message={undoMessage}
        onUndo={handleUndo}
        onDismiss={handleDismissUndo}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topHeaderBar: {
    paddingHorizontal: DesignTokens.spacing.md,
    paddingBottom: DesignTokens.spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  speechEnginePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: DesignTokens.spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  speechEnginePillText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  speechSettingsBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButton: {
    padding: 6,
    marginLeft: -6,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: DesignTokens.spacing.md,
    paddingTop: DesignTokens.spacing.xs,
    paddingBottom: DesignTokens.spacing.xl,
    alignItems: 'center',
  },
  heroSection: {
    width: '100%',
    alignItems: 'center',
    marginTop: DesignTokens.spacing.md,
    marginBottom: DesignTokens.spacing.md,
  },
  orbContainer: {
    marginVertical: DesignTokens.spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    ...Typography.title,
    textAlign: 'center',
    marginTop: DesignTokens.spacing.md,
    marginBottom: DesignTokens.spacing.xs,
  },
  heroSubtitle: {
    ...Typography.secondary,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: DesignTokens.spacing.lg,
    maxWidth: 320,
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: DesignTokens.spacing.md,
    paddingVertical: DesignTokens.spacing.xs,
  },
  statusText: {
    ...Typography.secondary,
    fontWeight: '600',
  },
  transcriptionContainer: {
    width: '100%',
    maxWidth: 360,
    paddingHorizontal: DesignTokens.spacing.md,
    marginTop: DesignTokens.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transcriptionText: {
    ...Typography.heading,
    textAlign: 'center',
    lineHeight: 28,
  },
  errorContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: DesignTokens.spacing.md,
    paddingHorizontal: DesignTokens.spacing.md,
  },
  errorText: {
    ...Typography.secondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  retryButton: {
    marginTop: DesignTokens.spacing.sm,
    paddingVertical: DesignTokens.spacing.xs,
    paddingHorizontal: DesignTokens.spacing.md,
    minHeight: 44,
    justifyContent: 'center',
  },
  retryButtonText: {
    ...Typography.secondary,
    fontWeight: '600',
  },
  voiceActionCardWrap: {
    width: '100%',
    maxWidth: 340,
    marginTop: DesignTokens.spacing.md,
  },
  bottomWaveSection: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: Platform.OS === 'android' ? DesignTokens.spacing.md + 2 : DesignTokens.spacing.lg + 4,
  },
});
