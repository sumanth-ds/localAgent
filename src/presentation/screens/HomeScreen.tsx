import ExpoAgentTools from '../../../modules/expo-agent-tools/src';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, BackHandler, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { VoiceOrb } from '../components/VoiceOrb';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { UndoSnackbar } from '../components/UndoSnackbar';
import { ScreenHeader } from '../components/ScreenHeader';
import { AppIcon } from '../components/AppIcon';
import { AgentActionCard } from '../components/AgentActionCard';
import { useAgentActionStore } from '../../state/useAgentActionStore';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { useConversationStore } from '../../state/useConversationStore';
import { useSettingsStore } from '../../state/useSettingsStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { WakeWordEngine } from '../../engine/voice/WakeWordEngine';
import { NativeSpeechEngine } from '../../engine/voice/NativeSpeechEngine';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';
import type { ToolCallPayload } from '../../types/tools';

const orchestrator = new AIOrchestrator();

export const HomeScreen: React.FC<{ assistantInvocationKey?: number; assistantTranscript?: string; onAssistantInvocationHandled?: () => void }> = ({ assistantInvocationKey = 0, assistantTranscript = '', onAssistantInvocationHandled }) => {
  const theme = useTheme();

  const status = useVoiceSessionStore((s) => s.status);
  const streamingResponse = useVoiceSessionStore((s) => s.streamingResponse);
  const error = useVoiceSessionStore((s) => s.error);

  const activeAction = useAgentActionStore((s) => s.activeAction);
  const executePendingAction = useAgentActionStore((s) => s.executePendingAction);
  const cancelPendingAction = useAgentActionStore((s) => s.cancelPendingAction);

  // Read wake word configuration directly from global settings store
  const wakeWordEnabled = useSettingsStore((s) => s.config.wakeWordEnabled);

  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [pendingToolCall, setPendingToolCall] = useState<ToolCallPayload | null>(null);
  const [undoVisible, setUndoVisible] = useState(false);
  const [undoMessage, setUndoMessage] = useState('');

  const wakeWordRef = useRef<WakeWordEngine | null>(null);
  const isListeningRef = useRef(false);
  const captureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const allowFollowUpRef = useRef(false);
  const [wakeWordArmed, setWakeWordArmed] = useState(false);

  const clearCaptureTimer = () => {
    if (captureTimerRef.current) clearTimeout(captureTimerRef.current);
    captureTimerRef.current = null;
  };

  // Handle Android hardware back press on Voice Screen
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (confirmModalVisible) {
        setConfirmModalVisible(false);
        return true;
      }
      if (activeAction) {
        cancelPendingAction();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [confirmModalVisible, activeAction]);


  // ─── Voice Input Handlers ──────────────────────────────────────────────────
  const startVoiceInput = useCallback(async (allowFollowUp = true) => {
    if (isListeningRef.current) return;
    isListeningRef.current = true;
    allowFollowUpRef.current = allowFollowUp;
    clearCaptureTimer();

    // Stop the one-shot wake session before opening the user capture session.
    await wakeWordRef.current?.stopListening();

    useVoiceSessionStore.getState().setError(null);
    const speechEngine = NativeSpeechEngine.getInstance();

    speechEngine.setCallbacks({
      onStateChange: (st) => {
        if (st === 'RECORDING' || st === 'LISTENING') {
          useVoiceSessionStore.getState().setStatus('LISTENING');
        } else if (st === 'PROCESSING') {
          useVoiceSessionStore.getState().setStatus('THINKING');
        }
      },
      onPartialResult: (partialText) => {
        useVoiceSessionStore.getState().setStreamingResponse(partialText);
      },
      onFinalResult: async (finalText) => {
        clearCaptureTimer();
        isListeningRef.current = false;
        if (finalText && finalText.trim()) {
          useVoiceSessionStore.getState().setStreamingResponse(finalText);
          useConversationStore.getState().addMessage({ sender: 'user', text: finalText.trim() });
          if (allowFollowUpRef.current && useSettingsStore.getState().audioFeedbackEnabled) {
            NativeSpeechEngine.getInstance().onTtsComplete(() => {
              if (!isListeningRef.current) startVoiceInputRef.current(false);
            });
          }
          const reply = await orchestrator.processUtterance(finalText.trim(), false, true);
          if (reply && !reply.startsWith('Error:')) useConversationStore.getState().addMessage({ sender: 'assistant', text: reply });
        } else {
          useVoiceSessionStore.getState().setStatus('IDLE');
        }
      },
      onError: (err) => {
        clearCaptureTimer();
        isListeningRef.current = false;
        const lower = err.toLowerCase();
        if (
          lower.includes('no speech') ||
          lower.includes('no match') ||
          lower.includes('language') ||
          lower.includes('pack')
        ) {
          useVoiceSessionStore.getState().setStatus('IDLE');
          useVoiceSessionStore.getState().setStreamingResponse('');
        } else {
          useVoiceSessionStore.getState().setError(err);
        }

      },
    });

    useVoiceSessionStore.getState().setStatus('LISTENING');
    useVoiceSessionStore.getState().setStreamingResponse('Listening...');
    const ok = await speechEngine.startListening();
    if (!ok) {
      clearCaptureTimer();
      isListeningRef.current = false;
      useVoiceSessionStore.getState().setStatus('IDLE');
      return;
    }
    captureTimerRef.current = setTimeout(() => {
      if (!isListeningRef.current) return;
      isListeningRef.current = false;
      NativeSpeechEngine.getInstance().stopListening().catch(() => {});
      useVoiceSessionStore.getState().setStatus('IDLE');
      useVoiceSessionStore.getState().setStreamingResponse('No speech heard. Tap the orb to try again.');
    }, 7000);
  }, []);

  const stopVoiceInput = useCallback(async () => {
    clearCaptureTimer();
    isListeningRef.current = false;
    const speechEngine = NativeSpeechEngine.getInstance();
    await speechEngine.stopListening();
    useVoiceSessionStore.getState().setStatus('IDLE');

  }, []);

  const startVoiceInputRef = useRef(startVoiceInput);
  startVoiceInputRef.current = startVoiceInput;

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
    const timer = setTimeout(() => startVoiceInputRef.current(false), 350);
    onAssistantInvocationHandled?.();
    return () => clearTimeout(timer);
  }, [assistantInvocationKey, assistantTranscript, onAssistantInvocationHandled]);

  // ─── Initialize WakeWordEngine ─────────────────────────────────────────────
  useEffect(() => {
    useVoiceSessionStore.getState().setStatus('IDLE');
    isListeningRef.current = false;

    const engine = new WakeWordEngine(() => {
      setWakeWordArmed(false);
      // Play acoustic earcon chime when wake-up command is heard
      if (ExpoAgentTools) {
        ExpoAgentTools.executeTool('play_wake_chime', '{}').catch(() => {});
      }

      useVoiceSessionStore.getState().setStatus('WAKE_DETECTED');
      useVoiceSessionStore.getState().setStreamingResponse("Hey, I'm listening...");

      setTimeout(() => {
        startVoiceInputRef.current(true);
      }, 350);
    }, () => setWakeWordArmed(false), (message) => {
      setWakeWordArmed(false);
      useVoiceSessionStore.getState().setError(message);
      useVoiceSessionStore.getState().setStreamingResponse(message);
    });
    wakeWordRef.current = engine;

    if (wakeWordEnabled) {
      engine.startListening().then(setWakeWordArmed).catch((e) => {
        setWakeWordArmed(false);
        useVoiceSessionStore.getState().setError(e?.message || 'Could not arm the wake phrase.');
      });
    } else {
      setWakeWordArmed(false);
    }

    return () => {
      isListeningRef.current = false;
      clearCaptureTimer();
      setWakeWordArmed(false);
      engine.stopListening().catch(() => {});
      if (NativeSpeechEngine.getInstance().getState() !== 'IDLE') {
        NativeSpeechEngine.getInstance().stopListening().catch(() => {});
      }
      useVoiceSessionStore.getState().setStatus('IDLE');
    };
  }, [wakeWordEnabled]);

  const handleMicToggle = useCallback(async () => {
    useVoiceSessionStore.getState().setError(null);
    if (status === 'LISTENING') {
      await stopVoiceInput();
    } else {
      await startVoiceInput(true);
    }
  }, [status, startVoiceInput, stopVoiceInput]);

  const handleConfirm = useCallback(async () => {
    setConfirmModalVisible(false);
    setPendingToolCall(null);
    useVoiceSessionStore.getState().appendStreamingResponse('Action confirmed and executed.');
  }, []);

  const handleCancel = useCallback(() => {
    setConfirmModalVisible(false);
    setPendingToolCall(null);
    useVoiceSessionStore.getState().appendStreamingResponse('Action cancelled.');
  }, []);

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
      case 'TRANSCRIBING':
        return 'Listening...';
      case 'THINKING':
      case 'EXECUTING_TOOL':
        return 'Thinking...';
      case 'SPEAKING':
        return 'Speaking...';
      case 'ERROR':
        return 'Microphone unavailable';
      default:
        return wakeWordArmed ? 'Wake phrase armed' : 'Ready';
    }
  };

  const getHintLabel = () => {
    switch (status) {
      case 'WAKE_DETECTED':
        return 'Wake word detected';
      case 'LISTENING':
        return 'Tap orb or mic to finish';
      case 'THINKING':
        return 'Local model reasoning...';
      case 'SPEAKING':
        return 'Tap orb to stop audio';
      case 'ERROR':
        return 'Tap orb to retry';
      default:
        return wakeWordArmed
          ? 'Say “Hey Agent” or tap the orb to talk'
          : wakeWordEnabled
          ? 'Wake phrase is off. Tap below to arm once, or tap the orb to talk.'
          : 'Tap orb to start talking';
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title="Voice"
        subtitle="Hands-free private assistant"
        showPrivacyBadge={true}
      />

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
            accessibilityLabel={status === 'LISTENING' ? 'Stop listening' : 'Start talking'}
          >
            <VoiceOrb status={status} wakeWordEnabled={wakeWordEnabled} />
          </TouchableOpacity>

          {/* Real-time Microphone Privacy Indicator */}
          <View
            style={[
              styles.micPrivacyBadge,
              {
                backgroundColor:
                    status === 'LISTENING' || status === 'WAKE_DETECTED' || wakeWordArmed
                    ? theme.isDark ? 'rgba(239, 68, 68, 0.12)' : 'rgba(220, 38, 38, 0.10)'
                    : theme.surfaceElevated,
                borderColor:
                  status === 'LISTENING' || status === 'WAKE_DETECTED' ? theme.accentDanger : wakeWordArmed ? theme.accentSecondary : theme.cardBorder,
              },
            ]}
          >
            <View
              style={[
                styles.micDot,
                {
                  backgroundColor:
                    status === 'LISTENING' || status === 'WAKE_DETECTED' ? theme.accentDanger : wakeWordArmed ? theme.accentSecondary : theme.textMuted,
                },
              ]}
            />
            <Text
              style={[
                styles.micPrivacyText,
                {
                  color:
                    status === 'LISTENING' || status === 'WAKE_DETECTED' ? theme.accentDanger : wakeWordArmed ? theme.accentSecondary : theme.textSecondary,
                },
              ]}
            >
              {status === 'LISTENING' || status === 'WAKE_DETECTED'
                ? '● Microphone active (Android speech service)'
                : wakeWordArmed ? 'Wake phrase listening (one session)' : 'Microphone inactive'}
            </Text>
          </View>

          <Text style={[styles.statusTitle, { color: theme.textPrimary }]}>
            {getStatusLabel()}
          </Text>

          <Text style={[styles.hintSubtitle, { color: theme.textSecondary }]}>
            {getHintLabel()}
          </Text>

          {wakeWordEnabled && !wakeWordArmed && status === 'IDLE' && (
            <TouchableOpacity
              style={[styles.rearmButton, { backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder }]}
              onPress={async () => setWakeWordArmed(await (wakeWordRef.current?.startListening() ?? Promise.resolve(false)))}
              accessibilityLabel="Arm wake phrase for one listening session"
            >
              <Text style={[styles.rearmButtonText, { color: theme.accentPrimary }]}>Arm wake phrase</Text>
            </TouchableOpacity>
          )}

          {/* Transcript / Spoken Response Area */}
          {(streamingResponse || error) && (
            <View
              style={[
                styles.responseBox,
                {
                  backgroundColor: theme.card,
                  borderColor: error ? theme.accentDanger : theme.cardBorder,
                },
              ]}
            >
              <Text
                style={[
                  styles.responseText,
                  {
                    color: error ? theme.accentDanger : theme.textPrimary,
                  },
                ]}
              >
                {error || streamingResponse}
              </Text>
            </View>
          )}

          {/* Real-time Agent Action Card (YouTube, WhatsApp, Telegram, etc.) */}
          {activeAction && (
            <View style={styles.voiceActionCardWrap}>
              <AgentActionCard
                action={activeAction}
                onConfirm={async () => {
                  await executePendingAction();
                }}
                onCancel={() => {
                  cancelPendingAction();
                }}
              />
            </View>
          )}
        </View>

        {/* Privacy Assurance Footnote */}
        <View style={styles.privacyFootnote}>
          <AppIcon name="shield" size={14} color={theme.accentSecondary} />
          <Text style={[styles.privacyFootnoteText, { color: theme.textMuted }]}>
            Speech recognition is provided by your Android speech service
          </Text>
        </View>
      </ScrollView>

      {/* Floating Mic Quick Toggle */}
      <TouchableOpacity
        style={[
          styles.floatingMic,
          {
            backgroundColor: status === 'LISTENING' ? theme.accentDanger : theme.accentPrimary,
            shadowColor: theme.shadowColor,
          },
        ]}
        onPress={handleMicToggle}
        activeOpacity={0.8}
        accessibilityLabel={status === 'LISTENING' ? 'Stop listening' : 'Start listening'}
      >
        <AppIcon
          name={status === 'LISTENING' ? 'stop' : 'mic'}
          size={24}
          color="#FFFFFF"
        />
      </TouchableOpacity>

      <ConfirmationModal
        visible={confirmModalVisible}
        toolCall={pendingToolCall}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />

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
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: DesignTokens.spacing.md,
    paddingBottom: 110, // Bottom nav + floating mic clearance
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
