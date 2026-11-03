import React, { useState, useEffect, useRef, useCallback } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';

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

  // Read wake word configuration directly from global settings store
  const wakeWordEnabled = useSettingsStore((s) => s.config.wakeWordEnabled);

  const [undoVisible, setUndoVisible] = useState(false);
  const [undoMessage, setUndoMessage] = useState('');
  const [bargeListening, setBargeListening] = useState(false);

  const isListeningRef = useRef(false);
  const captureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const assistantSpeakingRef = useRef(false);
  const suppressSpeechEndRef = useRef(false);
  const assistantSpeechStartedRef = useRef<() => void>(() => {});
  const assistantSpeechEndedRef = useRef<() => void>(() => {});
  const pauseWakeDetectorRef = useRef(onPauseWakeDetector);
  const armWakeDetectorRef = useRef(onArmWakeDetector);
  pauseWakeDetectorRef.current = onPauseWakeDetector;
  armWakeDetectorRef.current = onArmWakeDetector;

  const clearCaptureTimer = () => {
    if (captureTimerRef.current) clearTimeout(captureTimerRef.current);
    captureTimerRef.current = null;
  };

  // 15-second generous silence timeout for natural, unhurried voice interaction
  const finishFollowUpWindow = useCallback(() => {
    clearCaptureTimer();
    captureTimerRef.current = setTimeout(() => {
      if (assistantSpeakingRef.current) return;
      isListeningRef.current = false;
      void NativeSpeechEngine.getInstance().stopListening();
      useVoiceSessionStore.getState().setStatus('IDLE');
      useVoiceSessionStore.getState().setStreamingResponse('');
      if (useSettingsStore.getState().config.wakeWordEnabled) {
        void armWakeDetectorRef.current?.();
      }
    }, 15000);
  }, []);

  // Stop speech playback and listening whenever navigating away from Voice Mode
  useEffect(() => {
    if (!active) {
      clearCaptureTimer();
      isListeningRef.current = false;
      assistantSpeakingRef.current = false;
      NativeSpeechEngine.getInstance().stopSpeaking();
      void NativeSpeechEngine.getInstance().stopListening();
      useVoiceSessionStore.getState().setStatus('IDLE');
    }
  }, [active]);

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

  // ─── Voice Input Handlers ──────────────────────────────────────────────────
  const startVoiceInput = useCallback(async (bargeMode = false) => {
    if (isListeningRef.current) return;
    isListeningRef.current = true;
    clearCaptureTimer();

    // Pause wake detection before acquiring mic for STT
    await pauseWakeDetectorRef.current?.();

    useVoiceSessionStore.getState().setError(null);
    const speechEngine = NativeSpeechEngine.getInstance();

    speechEngine.setCallbacks({
      onStateChange: (st) => {
        if (st === 'RECORDING' || st === 'LISTENING') {
          if (bargeMode && (assistantSpeakingRef.current || speechEngine.isCurrentlySpeaking())) {
            setBargeListening(true);
            return;
          }
          setBargeListening(false);
          useVoiceSessionStore.getState().setStatus('LISTENING');
        } else if (st === 'PROCESSING') {
          useVoiceSessionStore.getState().setStatus('THINKING');
        }
      },
      onSpeechStarted: () => {
        // Keep mic open and reset watchdog while user speaks
        clearCaptureTimer();
        if (bargeMode && speechEngine.isCurrentlySpeaking()) {
          useVoiceSessionStore.getState().setStatus('INTERRUPTED');
        }
      },
      onSpeechEnded: () => {
        if (!assistantSpeakingRef.current) {
          useVoiceSessionStore.getState().setStatus('TRANSCRIBING');
        }
      },
      onPartialResult: (partialText) => {
        clearCaptureTimer();
        if (speechEngine.isCurrentlySpeaking() && bargeMode) {
          const assistantText = useVoiceSessionStore.getState().streamingResponse;
          if (speechEngine.isLikelyTtsEcho(partialText, assistantText)) {
            useVoiceSessionStore.getState().setStatus('SPEAKING');
            return;
          }
          bargeMode = false;
          setBargeListening(false);
          assistantSpeakingRef.current = false;
          useVoiceSessionStore.getState().setStatus('INTERRUPTED');
          suppressSpeechEndRef.current = true;
          void orchestrator.interruptForBargeIn().finally(() => {
            setTimeout(() => { suppressSpeechEndRef.current = false; }, 250);
          });
          useVoiceSessionStore.getState().setStatus('LISTENING');
        }
        useVoiceSessionStore.getState().setStreamingResponse(partialText);
      },
      onFinalResult: async (finalText) => {
        clearCaptureTimer();
        isListeningRef.current = false;
        setBargeListening(false);

        const ttsStillSpeaking = speechEngine.isCurrentlySpeaking();
        if (ttsStillSpeaking && bargeMode && speechEngine.isLikelyTtsEcho(
          finalText,
          useVoiceSessionStore.getState().streamingResponse,
        )) {
          useVoiceSessionStore.getState().setStatus('SPEAKING');
          return;
        }

        if (ttsStillSpeaking && bargeMode) {
          assistantSpeakingRef.current = false;
          suppressSpeechEndRef.current = true;
          await orchestrator.interruptForBargeIn();
          suppressSpeechEndRef.current = false;
        }

        if (finalText && finalText.trim()) {
          const userUtterance = finalText.trim();
          useVoiceSessionStore.getState().setStreamingResponse(userUtterance);
          useVoiceSessionStore.getState().setStatus('THINKING');
          useConversationStore.getState().addMessage({ sender: 'user', text: userUtterance });

          usePrivacyAuditStore.getState().logEvent(
            'VOICE_SESSION',
            `User speech transcribed locally: "${userUtterance}"`,
            'Local Speech-to-Text'
          );

          const reply = await orchestrator.processUtterance(userUtterance, false, true);
          if (reply && !reply.startsWith('Error:')) {
            useConversationStore.getState().addMessage({ sender: 'assistant', text: reply });
          }

          if (!useSettingsStore.getState().audioFeedbackEnabled) {
            useVoiceSessionStore.getState().setStatus('IDLE');
            useVoiceSessionStore.getState().setStreamingResponse('');
            if (useSettingsStore.getState().config.wakeWordEnabled) {
              void armWakeDetectorRef.current?.();
            }
          }
        } else {
          useVoiceSessionStore.getState().setStatus('IDLE');
          useVoiceSessionStore.getState().setStreamingResponse('');
          if (useSettingsStore.getState().config.wakeWordEnabled) {
            void armWakeDetectorRef.current?.();
          }
        }
      },
      onError: (err) => {
        clearCaptureTimer();
        isListeningRef.current = false;
        setBargeListening(false);
        const lower = err.toLowerCase();
        if (
          lower.includes('no speech') ||
          lower.includes('no match') ||
          lower.includes('language') ||
          lower.includes('pack')
        ) {
          if (assistantSpeakingRef.current || speechEngine.isCurrentlySpeaking()) {
            useVoiceSessionStore.getState().setStatus('SPEAKING');
          } else {
            useVoiceSessionStore.getState().setStatus('IDLE');
            useVoiceSessionStore.getState().setStreamingResponse('');
            if (useSettingsStore.getState().config.wakeWordEnabled) void armWakeDetectorRef.current?.();
          }
        } else {
          useVoiceSessionStore.getState().setError(err);
        }
      },
      onAssistantSpeaking: () => assistantSpeechStartedRef.current(),
      onAssistantSpeechEnded: () => assistantSpeechEndedRef.current(),
    });

    useVoiceSessionStore.getState().setStatus('LISTENING');
    const ok = await speechEngine.startListening();
    if (!ok) {
      clearCaptureTimer();
      isListeningRef.current = false;
      setBargeListening(false);
      useVoiceSessionStore.getState().setStatus('IDLE');
      return;
    }
    finishFollowUpWindow();
  }, [finishFollowUpWindow]);

  const stopVoiceInput = useCallback(async () => {
    clearCaptureTimer();
    isListeningRef.current = false;
    const speechEngine = NativeSpeechEngine.getInstance();
    await speechEngine.stopListening();
    useVoiceSessionStore.getState().setStatus('IDLE');
    useVoiceSessionStore.getState().setStreamingResponse('');
    usePrivacyAuditStore.getState().logEvent(
      'VOICE_SESSION',
      'Voice session stopped; microphone returned to wake word standby',
      'Voice Mode Lifecycle'
    );
    if (useSettingsStore.getState().config.wakeWordEnabled) {
      void armWakeDetectorRef.current?.();
    }
  }, []);

  const startVoiceInputRef = useRef(startVoiceInput);
  startVoiceInputRef.current = startVoiceInput;

  // ─── Continuous Conversation Handlers ──────────────────────────────────────
  assistantSpeechStartedRef.current = () => {
    assistantSpeakingRef.current = true;
    clearCaptureTimer();
    useVoiceSessionStore.getState().setStatus('SPEAKING');
    usePrivacyAuditStore.getState().logEvent(
      'VOICE_SESSION',
      'Assistant speaking response locally via TTS',
      'Local Text-to-Speech'
    );
  };

  assistantSpeechEndedRef.current = () => {
    assistantSpeakingRef.current = false;
    setBargeListening(false);

    if (suppressSpeechEndRef.current) {
      suppressSpeechEndRef.current = false;
      return;
    }

    // Continuous voice dialogue: seamlessly open microphone for user follow-up!
    if (active) {
      usePrivacyAuditStore.getState().logEvent(
        'VOICE_SESSION',
        'Assistant finished speaking; listening for next turn',
        'Continuous Voice Pipeline'
      );
      useVoiceSessionStore.getState().setStatus('LISTENING');
      useVoiceSessionStore.getState().setStreamingResponse('');

      // Small 150ms buffer to allow Android audio session to switch from speaker to mic
      setTimeout(() => {
        if (!assistantSpeakingRef.current) {
          void startVoiceInputRef.current(false);
        }
      }, 150);
    } else {
      useVoiceSessionStore.getState().setStatus('IDLE');
      useVoiceSessionStore.getState().setStreamingResponse('');
      if (useSettingsStore.getState().config.wakeWordEnabled) {
        void armWakeDetectorRef.current?.();
      }
    }
  };

  useEffect(() => {
    const speechEngine = NativeSpeechEngine.getInstance();
    speechEngine.setCallbacks({
      onAssistantSpeaking: () => assistantSpeechStartedRef.current(),
      onAssistantSpeechEnded: () => assistantSpeechEndedRef.current(),
    });
    return () => {
      isListeningRef.current = false;
      clearCaptureTimer();
      if (speechEngine.getState() !== 'IDLE') speechEngine.stopListening().catch(() => {});
      useVoiceSessionStore.getState().setStatus('IDLE');
    };
  }, []);

  useEffect(() => {
    if (!assistantInvocationKey) return;
    if (assistantTranscript.trim()) {
      const utterance = assistantTranscript.trim();
      useConversationStore.getState().addMessage({ sender: 'user', text: utterance });
      useVoiceSessionStore.getState().setStatus('THINKING');
      void orchestrator.processUtterance(utterance, false, true).then((reply) => {
        useConversationStore.getState().addMessage({ sender: 'assistant', text: reply });
        if (reply.startsWith('Error:')) useVoiceSessionStore.getState().setError(reply);
      });
      onAssistantInvocationHandled?.();
      return;
    }
    useVoiceSessionStore.getState().setStatus('WAKE_DETECTED');
    const timer = setTimeout(() => startVoiceInputRef.current(), 350);
    onAssistantInvocationHandled?.();
    return () => clearTimeout(timer);
  }, [assistantInvocationKey, assistantTranscript, onAssistantInvocationHandled]);

  useEffect(() => {
    if (!wakeInvocationKey) return;
    useVoiceSessionStore.getState().setStatus('WAKE_DETECTED');
    const timer = setTimeout(() => startVoiceInputRef.current(), 350);
    return () => clearTimeout(timer);
  }, [wakeInvocationKey]);

  const handleMicToggle = useCallback(async () => {
    useVoiceSessionStore.getState().setError(null);
    const speechEngine = NativeSpeechEngine.getInstance();
    if (status === 'LISTENING' || (speechEngine.isCurrentlySpeaking() && isListeningRef.current)) {
      if (speechEngine.isCurrentlySpeaking()) {
        suppressSpeechEndRef.current = true;
        await orchestrator.interruptForBargeIn();
        assistantSpeakingRef.current = false;
      }
      await stopVoiceInput();
    } else if (speechEngine.isCurrentlySpeaking() || status === 'SPEAKING') {
      // Tap while speech is playing interrupts immediately and listens
      suppressSpeechEndRef.current = true;
      await orchestrator.interruptForBargeIn();
      assistantSpeakingRef.current = false;
      useVoiceSessionStore.getState().setStatus('IDLE');
      await startVoiceInput();
    } else {
      await startVoiceInput();
    }
  }, [status, startVoiceInput, stopVoiceInput]);

  const handleUndo = useCallback(() => {
    setUndoVisible(false);
  }, []);

  const handleDismissUndo = useCallback(() => {
    setUndoVisible(false);
  }, []);

  const getVoiceSubtitle = () => {
    switch (status) {
      case 'WAKE_DETECTED':
        return 'Hey Agent detected';
      case 'LISTENING':
      case 'TRANSCRIBING':
      case 'INTERRUPTED':
        return "I'm listening...";
      case 'THINKING':
      case 'EXECUTING_TOOL':
        return 'Thinking...';
      case 'SPEAKING':
        return 'Speaking...';
      case 'ERROR':
        return 'Tap orb to try again';
      default:
        return wakeDetectorActive
          ? 'Say "Hey Agent" or tap orb to talk'
          : 'Tap orb to start talking';
    }
  };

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

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      {/* Top Header Bar */}
      <View
        style={[
          styles.topHeaderBar,
          {
            paddingTop: Platform.OS === 'android' ? 12 : 8,
            backgroundColor: theme.background,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => {
            clearCaptureTimer();
            isListeningRef.current = false;
            assistantSpeakingRef.current = false;
            NativeSpeechEngine.getInstance().stopSpeaking();
            void NativeSpeechEngine.getInstance().stopListening();
            useVoiceSessionStore.getState().setStatus('IDLE');
            onTabChange?.('chat');
          }}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Back to chat"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <AppIcon name="arrow-left" size={24} color={theme.textPrimary} />
        </TouchableOpacity>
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
            accessibilityLabel={status === 'LISTENING' ? 'Stop listening' : status === 'SPEAKING' ? 'Speak to interrupt' : 'Start talking'}
          >
            <VoiceOrb status={status} wakeWordEnabled={wakeWordEnabled} size={106} isStatic={false} />
          </TouchableOpacity>

          <Text style={[styles.heroTitle, { color: theme.textPrimary }]}>
            Voice Assistant
          </Text>

          <Text style={[styles.heroSubtitle, { color: theme.textSecondary }]}>
            {getVoiceSubtitle()}
          </Text>

          {/* Clean Blended Processing / Thinking Indicator (No bounding box) */}
          {(status === 'THINKING' || status === 'EXECUTING_TOOL') && !error && (
            <View style={styles.blendedThinkingContainer}>
              <ActivityIndicator size="small" color={theme.accentWarning} style={{ marginRight: 8 }} />
              <Text style={[styles.blendedThinkingText, { color: theme.accentWarning }]}>
                {status === 'EXECUTING_TOOL' ? 'Executing skill locally…' : 'Thinking locally…'}
              </Text>
            </View>
          )}

          {/* Clean Blended Assistant Spoken Sentence (No bounding box) */}
          {status === 'SPEAKING' && (currentSpokenSentence || streamingResponse) && !error && (
            <View style={styles.blendedTextContainer}>
              <Text
                style={[
                  styles.assistantSpokenSentence,
                  { color: theme.isDark ? '#F8FAFC' : '#0F172A' },
                ]}
              >
                {currentSpokenSentence || streamingResponse}
              </Text>
            </View>
          )}

          {/* Clean Blended User Live Spoken Speech (Image 2 Aesthetic - No box) */}
          {(status === 'LISTENING' || status === 'TRANSCRIBING' || status === 'THINKING') &&
            streamingResponse &&
            streamingResponse !== 'Listening...' &&
            !error && (
              renderBlendedTranscription(streamingResponse)
          )}

          {/* Subtle Error Message (Blends seamlessly with retry trigger) */}
          {error && (
            <View style={styles.blendedErrorContainer}>
              <Text style={[styles.blendedErrorText, { color: theme.accentDanger }]}>
                {error}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  useVoiceSessionStore.getState().setError(null);
                  void startVoiceInput();
                }}
                style={styles.retryButton}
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
        <SiriAudioWaveRibbon status={status} />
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
    justifyContent: 'flex-start',
    zIndex: 10,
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
