import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, StatusBar, BackHandler, Text, StyleSheet, TouchableOpacity, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { VoiceOrb } from '../components/VoiceOrb';
import { UndoSnackbar } from '../components/UndoSnackbar';
import { ScreenHeader } from '../components/ScreenHeader';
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
  const headerTopPadding = Math.max(statusBarHeight, insets.top, 36) + (Platform.OS === 'android' ? 10 : 8);

  const status = useVoiceSessionStore((s) => s.status);
  // While the tab is off-screen, skip per-token streaming updates so chat
  // inference does not re-render this whole screen on every token.
  const streamingResponse = useVoiceSessionStore((s) => (active ? s.streamingResponse : ''));
  const currentSpokenSentence = useVoiceSessionStore((s) => (active ? s.currentSpokenSentence : ''));
  const error = useVoiceSessionStore((s) => s.error);
  const responseScrollRef = useRef<ScrollView>(null);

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
  const bargeCaptureAttemptedRef = useRef(false);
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

  const finishFollowUpWindow = useCallback(() => {
    clearCaptureTimer();
    captureTimerRef.current = setTimeout(() => {
      if (assistantSpeakingRef.current || !isListeningRef.current) return;
      isListeningRef.current = false;
      void NativeSpeechEngine.getInstance().stopListening();
      useVoiceSessionStore.getState().setStatus('IDLE');
      useVoiceSessionStore.getState().setStreamingResponse('');
      if (useSettingsStore.getState().config.wakeWordEnabled) {
        void armWakeDetectorRef.current?.();
      }
    }, 7000);
  }, []);

  // Stop speech playback and listening whenever the user navigates away from Voice Mode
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

  // Handle Android hardware back press on Voice Screen
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeAction) {
        cancelPendingAction();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeAction]);


  // ─── Voice Input Handlers ──────────────────────────────────────────────────
  const startVoiceInput = useCallback(async (bargeMode = false) => {
    if (isListeningRef.current) return;
    isListeningRef.current = true;
    if (!bargeMode) bargeCaptureAttemptedRef.current = false;
    const wasAlreadySpeaking = NativeSpeechEngine.getInstance().isCurrentlySpeaking();
    clearCaptureTimer();

    // End the explicitly armed wake session before opening the command microphone.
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
        // Show a distinct interruption response as soon as Android's VAD
        // detects speech. Text recognition then confirms and cuts TTS.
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
        bargeCaptureAttemptedRef.current = false;
        if (finalText && finalText.trim()) {
          const userUtterance = finalText.trim();
          useVoiceSessionStore.getState().setStreamingResponse(userUtterance);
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

    if (bargeMode && wasAlreadySpeaking) {
      assistantSpeakingRef.current = true;
      useVoiceSessionStore.getState().setStatus('SPEAKING');
    } else {
      useVoiceSessionStore.getState().setStatus('LISTENING');
      useVoiceSessionStore.getState().setStreamingResponse('Listening...');
    }
    const ok = await speechEngine.startListening();
    if (!ok) {
      clearCaptureTimer();
      isListeningRef.current = false;
      setBargeListening(false);
      useVoiceSessionStore.getState().setStatus('IDLE');
      return;
    }
    if (!bargeMode || !wasAlreadySpeaking) finishFollowUpWindow();
  }, []);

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

  assistantSpeechStartedRef.current = () => {
    assistantSpeakingRef.current = true;
    useVoiceSessionStore.getState().setStatus('SPEAKING');
    usePrivacyAuditStore.getState().logEvent(
      'VOICE_SESSION',
      'Assistant speaking response locally via TTS',
      'Local Text-to-Speech'
    );
    if (isListeningRef.current || bargeCaptureAttemptedRef.current) return;
    bargeCaptureAttemptedRef.current = true;
    void startVoiceInputRef.current(true);
  };
  assistantSpeechEndedRef.current = () => {
    assistantSpeakingRef.current = false;
    setBargeListening(false);
    bargeCaptureAttemptedRef.current = false;
    if (suppressSpeechEndRef.current) {
      suppressSpeechEndRef.current = false;
      return;
    }
    // Enter 5-second conversational follow-up window (Gemini/Siri style)
    if (isListeningRef.current) {
      useVoiceSessionStore.getState().setStatus('LISTENING');
      useVoiceSessionStore.getState().setStreamingResponse('Listening for your next question…');
      finishFollowUpWindow();
    } else {
      usePrivacyAuditStore.getState().logEvent(
        'VOICE_SESSION',
        'Assistant finished speaking; returned to wake word standby',
        'Voice Mode Lifecycle'
      );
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
      useVoiceSessionStore.getState().setStreamingResponse('Thinking locally…');
      void orchestrator.processUtterance(utterance, false, true).then((reply) => {
        useConversationStore.getState().addMessage({ sender: 'assistant', text: reply });
        if (reply.startsWith('Error:')) useVoiceSessionStore.getState().setError(reply);
      });
      onAssistantInvocationHandled?.();
      return;
    }
    useVoiceSessionStore.getState().setStatus('WAKE_DETECTED');
    useVoiceSessionStore.getState().setStreamingResponse('Wake detected. Getting ready to listen…');
    const timer = setTimeout(() => startVoiceInputRef.current(), 350);
    onAssistantInvocationHandled?.();
    return () => clearTimeout(timer);
  }, [assistantInvocationKey, assistantTranscript, onAssistantInvocationHandled]);

  const handleSuggestionPrompt = useCallback((displayLabel: string, promptText: string) => {
    useConversationStore.getState().addMessage({ sender: 'user', text: displayLabel });
    useVoiceSessionStore.getState().setStatus('THINKING');
    useVoiceSessionStore.getState().setStreamingResponse('Thinking locally…');
    void orchestrator.processUtterance(promptText, false, true).then((reply) => {
      useConversationStore.getState().addMessage({ sender: 'assistant', text: reply });
      if (reply.startsWith('Error:')) useVoiceSessionStore.getState().setError(reply);
    });
  }, []);

  useEffect(() => {
    if (!wakeInvocationKey) return;
    useVoiceSessionStore.getState().setStatus('WAKE_DETECTED');
    useVoiceSessionStore.getState().setStreamingResponse("Hey, I'm listening...");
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
        bargeCaptureAttemptedRef.current = false;
      }
      await stopVoiceInput();
    } else if (speechEngine.isCurrentlySpeaking() || status === 'SPEAKING') {
      // A tap while speech is playing is an immediate user interruption.
      suppressSpeechEndRef.current = true;
      await orchestrator.interruptForBargeIn();
      assistantSpeakingRef.current = false;
      bargeCaptureAttemptedRef.current = false;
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

  const getStatusLabel = () => {
    switch (status) {
      case 'WAKE_DETECTED':
        return "Hey, I'm listening";
      case 'LISTENING':
        return 'Listening...';
      case 'TRANSCRIBING':
        return 'Understanding...';
      case 'THINKING':
      case 'EXECUTING_TOOL':
        return 'Thinking...';
      case 'SPEAKING':
        return 'Speaking...';
      case 'INTERRUPTED':
        return 'I’m listening';
      case 'ERROR':
        return error?.toLowerCase().includes('wake phrase') || error?.toLowerCase().includes('wake session')
          ? 'Wake phrase not detected'
          : 'Microphone unavailable';
      default:
        return wakeDetectorActive ? 'Wake phrase armed' : 'Ready';
    }
  };

  const getHintLabel = () => {
    switch (status) {
      case 'WAKE_DETECTED':
        return 'Wake word detected';
      case 'LISTENING':
        return 'Tap orb or mic to finish';
      case 'TRANSCRIBING':
        return 'Getting your words ready…';
      case 'THINKING':
        return 'Local model reasoning...';
      case 'SPEAKING':
        return bargeListening ? 'I’m speaking and listening. Say something to interrupt.' : 'Speak anytime to interrupt';
      case 'INTERRUPTED':
        return 'Go ahead. I’ve paused my reply.';
      case 'ERROR':
        return wakeWordEnabled
          ? 'Tap Arm wake phrase to resume'
          : 'Tap orb to try again';
      default:
        return wakeDetectorActive
          ? 'Say “Hey Agent” or tap the orb to talk'
          : wakeWordEnabled
          ? 'Arm Hey Agent once to use it repeatedly. Each voice turn closes after 7 seconds of silence.'
          : 'Tap orb to start talking';
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      {/* Top Left Close ⓧ Button matching photo */}
      <View
        style={[
          styles.topHeaderBar,
          {
            paddingTop: Platform.OS === 'android' ? 10 : 8,
            backgroundColor: theme.background,
          },
        ]}
      >
        <TouchableOpacity
          style={[
            styles.closeButton,
            {
              backgroundColor: theme.isDark ? '#1C202C' : '#EFF2F6',
              borderColor: theme.border,
            },
          ]}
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
          accessibilityLabel="Close voice mode"
        >
          <Text style={[styles.closeText, { color: theme.textSecondary }]}>Close</Text>
          <View style={[styles.closeIconCircle, { backgroundColor: theme.isDark ? '#2D3448' : '#DDE3EA' }]}>
            <AppIcon name="close" size={10} color={theme.textPrimary} />
          </View>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Main Voice Interactive Area */}
        <View style={styles.centerArea}>
          <TouchableOpacity
            style={styles.orbWrapper}
            onPress={handleMicToggle}
            activeOpacity={0.88}
            accessibilityLabel={status === 'LISTENING' ? 'Stop listening' : status === 'SPEAKING' ? 'Speak to interrupt' : 'Start talking'}
          >
            <VoiceOrb status={status} wakeWordEnabled={wakeWordEnabled} />
          </TouchableOpacity>

          <Text style={[styles.voiceTitle, { color: theme.textPrimary }]}>
            Voice Assistant
          </Text>

          <Text style={[styles.voiceSubtitle, { color: theme.textSecondary }]}>
            {status === 'LISTENING'
              ? 'Listening… tap to finish'
              : status === 'SPEAKING'
              ? 'Speaking… tap to interrupt'
              : status === 'THINKING'
              ? 'Thinking…'
              : 'Say "Hey Agent" or tap the screen to talk'}
          </Text>

          {/* Prompt Suggestion Chips matching photo */}
          <View style={styles.suggestionRow}>
            <TouchableOpacity
              style={[
                styles.suggestionChip,
                {
                  backgroundColor: theme.isDark ? '#161B26' : '#F1F4F9',
                  borderColor: theme.border,
                },
              ]}
              onPress={() => {
                handleSuggestionPrompt('Ask about science', 'Explain an interesting fact about science in one simple sentence.');
              }}
              activeOpacity={0.75}
            >
              <Text style={[styles.suggestionChipText, { color: theme.textPrimary }]}>
                Ask about science
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.suggestionChip,
                {
                  backgroundColor: theme.isDark ? '#161B26' : '#F1F4F9',
                  borderColor: theme.border,
                },
              ]}
              onPress={() => {
                handleSuggestionPrompt('Tell me a story', 'Tell me a short two-sentence imaginative story.');
              }}
              activeOpacity={0.75}
            >
              <Text style={[styles.suggestionChipText, { color: theme.textPrimary }]}>
                Tell me a story
              </Text>
            </TouchableOpacity>
          </View>

          {/* Processing / Thinking Fallback Indicator */}
          {(status === 'THINKING' || status === 'EXECUTING_TOOL') && !error && (
            <View
              style={[
                styles.responseBox,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.accentWarning,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingVertical: DesignTokens.spacing.md,
                },
              ]}
            >
              <ActivityIndicator size="small" color={theme.accentWarning} style={{ marginRight: 10 }} />
              <Text style={[styles.responseText, { color: theme.accentWarning, fontWeight: '600' }]}>
                {status === 'EXECUTING_TOOL' ? 'Executing skill locally…' : 'Thinking and processing locally…'}
              </Text>
            </View>
          )}

          {/* Active Speaking Sentence (Clean Voice UI: Only show the currently spoken sentence, remove all accumulated response text) */}
          {status === 'SPEAKING' && (currentSpokenSentence || streamingResponse) && !error && (
            <View
              style={[
                styles.responseBox,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.accentPrimary,
                  paddingVertical: DesignTokens.spacing.md,
                  paddingHorizontal: DesignTokens.spacing.lg,
                  alignItems: 'center',
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, opacity: 0.9 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accentPrimary, marginRight: 8 }} />
                <Text style={{ fontSize: 12, color: theme.accentPrimary, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 }}>
                  Speaking
                </Text>
              </View>
              <Text
                style={[
                  styles.responseText,
                  {
                    color: theme.textPrimary,
                    fontSize: 16,
                    lineHeight: 24,
                    fontWeight: '500',
                    textAlign: 'center',
                  },
                ]}
              >
                {currentSpokenSentence || streamingResponse}
              </Text>
            </View>
          )}

          {/* User Live Spoken Speech */}
          {(status === 'LISTENING' || status === 'TRANSCRIBING') && streamingResponse && !error && (
            <View
              style={[
                styles.responseBox,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.borderSubtle,
                  paddingVertical: DesignTokens.spacing.sm,
                  paddingHorizontal: DesignTokens.spacing.md,
                },
              ]}
            >
              <Text
                style={[
                  styles.responseText,
                  {
                    color: theme.textSecondary,
                    fontStyle: 'italic',
                    textAlign: 'center',
                  },
                ]}
              >
                "{streamingResponse}"
              </Text>
            </View>
          )}

          {/* Error Message */}
          {error && (
            <View
              style={[
                styles.responseBox,
                {
                  backgroundColor: `${theme.accentDanger}15`,
                  borderColor: `${theme.accentDanger}40`,
                  paddingVertical: DesignTokens.spacing.sm,
                  paddingHorizontal: DesignTokens.spacing.md,
                },
              ]}
            >
              <Text style={[styles.responseText, { color: theme.accentDanger, textAlign: 'center' }]}>
                {error}
              </Text>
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

      {/* Fluid Siri Audio Wave Ribbon at bottom matching photo */}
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
    paddingTop: Platform.OS === 'android' ? 12 : 16,
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    zIndex: 10,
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
  voiceTitle: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
    textAlign: 'center',
    marginTop: 24,
    marginBottom: 8,
  },
  voiceSubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 26,
    paddingHorizontal: 24,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 16,
  },
  suggestionChip: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1,
  },
  suggestionChipText: {
    fontSize: 13,
    fontWeight: '500',
  },
  bottomWaveSection: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: Platform.OS === 'android' ? 18 : 28,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: DesignTokens.spacing.md,
    paddingBottom: 40,
    alignItems: 'center',
  },
  centerArea: {
    width: '100%',
    alignItems: 'center',
    marginVertical: DesignTokens.spacing.lg,
  },
  orbWrapper: {
    marginVertical: DesignTokens.spacing.sm,
  },
  micPrivacyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: DesignTokens.spacing.md,
    paddingVertical: 4,
    borderRadius: DesignTokens.borderRadius.full,
    borderWidth: 1,
    marginTop: DesignTokens.spacing.xs,
    marginBottom: DesignTokens.spacing.xs,
  },
  micDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  micPrivacyText: {
    ...Typography.smallMeta,
    fontSize: 11,
  },
  statusTitle: {
    ...Typography.screenTitle,
    textAlign: 'center',
    marginTop: DesignTokens.spacing.sm,
  },
  hintSubtitle: {
    ...Typography.secondary,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: DesignTokens.spacing.md,
  },
  responseBox: {
    width: '100%',
    maxWidth: 340,
    padding: DesignTokens.spacing.lg,
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    marginTop: DesignTokens.spacing.sm,
  },
  responseScrollView: {
    maxHeight: 160,
    width: '100%',
  },
  responseScrollContent: {
    paddingVertical: 2,
  },
  voiceActionCardWrap: {
    width: '100%',
    maxWidth: 340,
    marginTop: DesignTokens.spacing.md,
  },
  responseText: {
    ...Typography.body,
    textAlign: 'center',
    lineHeight: 22,
  },
  privacyFootnote: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: DesignTokens.spacing.xl,
    gap: 6,
  },
  privacyFootnoteText: {
    ...Typography.smallMeta,
    fontSize: 11,
  },
  floatingMic: {
    position: 'absolute',
    bottom: 96,
    alignSelf: 'center',
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  rearmButton: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 12,
  },
  rearmButtonText: {
    ...Typography.secondary,
    fontWeight: '600',
  },
});
