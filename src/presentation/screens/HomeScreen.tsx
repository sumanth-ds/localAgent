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

  // ─── Render Clean Blended Transcription (Image 2 Aesthetic) ─────────────────
  const renderBlendedTranscription = (text: string) => {
    if (!text || !text.trim()) return null;
    const clean = text.trim();

    // Natural punctuation / clause split: bold lead clause, muted trailing phrase
    const match = clean.match(/^([^,?.!]+[,?.!]?)\s*(.*)$/);
    let lead = clean;
    let trail = '';
    if (match && match[2]) {
      lead = match[1];
      trail = match[2];
    } else {
      const words = clean.split(' ');
      if (words.length > 5) {
        lead = words.slice(0, 5).join(' ');
        trail = words.slice(5).join(' ');
      }
    }

    return (
      <View style={styles.blendedTextContainer}>
        <Text style={styles.blendedParagraph}>
          <Text
            style={[
              styles.transcriptionLead,
              { color: theme.isDark ? '#FFFFFF' : '#0F172A' },
            ]}
          >
            {lead}
          </Text>
          {trail ? (
            <Text
              style={[
                styles.transcriptionTrail,
                { color: theme.isDark ? 'rgba(255, 255, 255, 0.48)' : 'rgba(15, 23, 42, 0.48)' },
              ]}
            >
              {' ' + trail}
            </Text>
          ) : null}
        </Text>
      </View>
    );
  };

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
            paddingTop: Platform.OS === 'android' ? 12 : 8,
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
          <AppIcon name="arrow-left" size={24} color={theme.textPrimary} />
        </TouchableOpacity>

        {/* Engine and Mode Pill Header Action */}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TouchableOpacity
            style={[
              styles.speechEnginePill,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
              },
            ]}
            onPress={() => setShowSpeechSettings(true)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Configure speech engine"
          >
            <AppIcon
              name={preferences.offlineOnly || preferences.enginePreference === 'sherpa-onnx' ? 'shield' : 'mic'}
              size={13}
              color={preferences.enginePreference === 'sherpa-onnx' ? theme.accentSecondary : theme.accentPrimary}
            />
            <Text
              style={[
                styles.speechEnginePillText,
                { color: theme.textPrimary },
              ]}
            >
              {preferences.enginePreference === 'sherpa-onnx'
                ? 'Sherpa-ONNX'
                : preferences.enginePreference === 'android'
                ? 'Android ASR'
                : 'Auto ASR'}
              {preferences.language ? ` · ${preferences.language}` : ''}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.speechSettingsBtn,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
            ]}
            onPress={() => setShowSpeechSettings(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Speech recognition settings"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <AppIcon name="sliders" size={17} color={theme.textPrimary} />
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
            <VoiceOrb status={voiceState.status} wakeWordEnabled={false} size={106} isStatic={false} />
          </TouchableOpacity>

          <Text style={[styles.heroTitle, { color: theme.textPrimary }]}>
            Voice Assistant
          </Text>

          <Text style={[styles.heroSubtitle, { color: theme.textSecondary }]}>
            {presentation.label}
          </Text>

          {/* Engine & Profile Indicator Badge */}
          <TouchableOpacity
            style={[styles.engineSubtitleBadge, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
            onPress={() => setShowSpeechSettings(true)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Speech Engine Settings"
          >
            <Text style={[styles.engineSubtitleBadgeText, { color: theme.textSecondary }]}>
              {preferences.enginePreference === 'sherpa-onnx'
                ? '🔒 100% On-Device Engine'
                : preferences.offlineOnly
                ? '🔒 Offline Preferred'
                : '⚡ Fast System Engine'}
              {' · '}
              <Text style={{ color: theme.accentPrimary, fontWeight: '600' }}>
                {preferences.performanceProfile.charAt(0).toUpperCase() + preferences.performanceProfile.slice(1)} Profile
              </Text>
            </Text>
          </TouchableOpacity>

          {/* Clean Blended Processing / Thinking Indicator */}
          {voiceState.status === 'thinking' && (
            <View style={styles.blendedThinkingContainer}>
              <ActivityIndicator size="small" color={theme.accentWarning} style={{ marginRight: 8 }} />
              <Text style={[styles.blendedThinkingText, { color: theme.accentWarning }]}>
                Thinking locally…
              </Text>
            </View>
          )}

          {/* Clean Blended Interrupted Indicator */}
          {voiceState.status === 'interrupted' && (
            <View style={styles.blendedThinkingContainer}>
              <Text style={[styles.blendedThinkingText, { color: theme.accentPrimary }]}>
                Listening to you…
              </Text>
            </View>
          )}

          {/* Clean Blended Assistant Spoken Response */}
          {voiceState.status === 'speaking' && voiceState.responseText ? (
            <View style={styles.blendedTextContainer}>
              <Text
                style={[
                  styles.assistantSpokenSentence,
                  { color: theme.isDark ? '#F8FAFC' : '#0F172A' },
                ]}
              >
                {voiceState.responseText}
              </Text>
            </View>
          ) : null}

          {/* Clean Blended User Live Spoken Speech */}
          {(voiceState.status === 'listening' || voiceState.status === 'thinking') &&
            voiceState.transcript &&
            voiceState.transcript !== 'Listening...' ? (
              renderBlendedTranscription(voiceState.transcript)
          ) : null}

          {/* Subtle Error Message with Actionable Recovery */}
          {voiceState.status === 'error' && (
            <View style={styles.blendedErrorContainer}>
              <Text style={[styles.blendedErrorText, { color: theme.accentDanger }]}>
                {voiceState.message}
              </Text>
              <TouchableOpacity
                onPress={() => void controller.retry()}
                style={styles.retryButton}
                accessibilityRole="button"
                accessibilityLabel="Retry voice action"
              >
                <Text style={[styles.retryButtonText, { color: theme.accentPrimary }]}>
                  Tap to retry
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Real-time Agent Action Card (YouTube, WhatsApp, Telegram, etc.) */}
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
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingBottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  speechEnginePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
  },
  speechEnginePillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  speechSettingsBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  engineSubtitleBadge: {
    marginTop: 8,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  engineSubtitleBadgeText: {
    fontSize: 11,
    letterSpacing: 0.1,
  },
  backButton: {
    padding: 6,
    marginLeft: -6,
  },
  closeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    gap: 6,
    borderWidth: 1,
  },
  closeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  closeIconCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: DesignTokens.spacing.sm,
    paddingBottom: 40,
    alignItems: 'center',
  },
  heroSection: {
    width: '100%',
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 18,
  },
  orbContainer: {
    marginVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
  heroSubtitle: {
    fontSize: 14,
    fontWeight: '400',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 20,
    maxWidth: 340,
  },
  // ─── Image 2 Clean Typography Blending with UI (No boxes or card outlines) ──
  blendedTextContainer: {
    width: '100%',
    maxWidth: 380,
    paddingHorizontal: DesignTokens.spacing.md,
    marginTop: DesignTokens.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blendedParagraph: {
    textAlign: 'center',
    lineHeight: 34,
  },
  transcriptionLead: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  transcriptionTrail: {
    fontSize: 22,
    fontWeight: '400',
    letterSpacing: -0.2,
  },
  assistantSpokenSentence: {
    fontSize: 20,
    fontWeight: '600',
    lineHeight: 30,
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  blendedThinkingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: DesignTokens.spacing.lg,
    paddingVertical: DesignTokens.spacing.xs,
  },
  blendedThinkingText: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  blendedErrorContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: DesignTokens.spacing.md,
    paddingHorizontal: DesignTokens.spacing.lg,
  },
  blendedErrorText: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  retryButton: {
    marginTop: 6,
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  retryButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  voiceActionCardWrap: {
    width: '100%',
    maxWidth: 340,
    marginTop: DesignTokens.spacing.lg,
  },
  bottomWaveSection: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: Platform.OS === 'android' ? 18 : 28,
  },
});
