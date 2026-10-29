import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Switch } from 'react-native';
import { VoiceOrb } from '../components/VoiceOrb';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { UndoSnackbar } from '../components/UndoSnackbar';
import { ScreenHeader } from '../components/ScreenHeader';
import { AppIcon } from '../components/AppIcon';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { WakeWordEngine } from '../../engine/voice/WakeWordEngine';
import { NativeSpeechEngine } from '../../engine/voice/NativeSpeechEngine';
import { useTheme, Typography, DesignTokens } from '../../constants/DesignTokens';
import type { ToolCallPayload } from '../../types/tools';

const orchestrator = new AIOrchestrator();

export const HomeScreen: React.FC = () => {
  const theme = useTheme();

  const status = useVoiceSessionStore((s) => s.status);
  const streamingResponse = useVoiceSessionStore((s) => s.streamingResponse);
  const error = useVoiceSessionStore((s) => s.error);

  const [wakeWordEnabled, setWakeWordEnabled] = useState(true);
  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [pendingToolCall, setPendingToolCall] = useState<ToolCallPayload | null>(null);
  const [undoVisible, setUndoVisible] = useState(false);
  const [undoMessage, setUndoMessage] = useState('');

  const wakeWordRef = useRef<WakeWordEngine | null>(null);
  const isListeningRef = useRef(false);

  // ─── Voice Input Handlers ──────────────────────────────────────────────────
  const startVoiceInput = useCallback(async () => {
    if (isListeningRef.current) return;
    isListeningRef.current = true;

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
        isListeningRef.current = false;
        if (finalText && finalText.trim()) {
          useVoiceSessionStore.getState().setStreamingResponse(finalText);
          const reply = await orchestrator.processUtterance(finalText.trim());
          // Speak output using local on-device TTS
          await speechEngine.speak(reply);
        } else {
          useVoiceSessionStore.getState().setStatus('IDLE');
        }
      },
      onError: (err) => {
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
      isListeningRef.current = false;
      useVoiceSessionStore.getState().setStatus('IDLE');
    }
  }, []);

  const stopVoiceInput = useCallback(async () => {
    isListeningRef.current = false;
    const speechEngine = NativeSpeechEngine.getInstance();
    await speechEngine.stopListening();
    useVoiceSessionStore.getState().setStatus('IDLE');
  }, []);

  const startVoiceInputRef = useRef(startVoiceInput);
  startVoiceInputRef.current = startVoiceInput;

  // ─── Initialize WakeWordEngine ─────────────────────────────────────────────
  useEffect(() => {
    useVoiceSessionStore.getState().setStatus('IDLE');
    isListeningRef.current = false;

    const engine = new WakeWordEngine(() => {
      useVoiceSessionStore.getState().setStatus('WAKE_DETECTED');
      useVoiceSessionStore.getState().setStreamingResponse("Hey, I'm listening");

      setTimeout(() => {
        startVoiceInputRef.current();
      }, 500);
    });
    wakeWordRef.current = engine;

    if (wakeWordEnabled) {
      engine.startListening().catch((e) => console.warn('WakeWord start error:', e));
    }

    return () => {
      isListeningRef.current = false;
      engine.stopListening().catch(() => {});
      if (NativeSpeechEngine.getInstance().getState() !== 'IDLE') {
        NativeSpeechEngine.getInstance().stopListening().catch(() => {});
      }
      useVoiceSessionStore.getState().setStatus('IDLE');
    };
  }, [wakeWordEnabled]);

  const handleToggleWakeWord = useCallback(async (val: boolean) => {
    setWakeWordEnabled(val);
    if (wakeWordRef.current) {
      if (val) {
        await wakeWordRef.current.startListening();
      } else {
        await wakeWordRef.current.stopListening();
      }
    }
  }, []);

  const handleMicToggle = useCallback(async () => {
    useVoiceSessionStore.getState().setError(null);
    if (status === 'LISTENING') {
      await stopVoiceInput();
    } else {
      await startVoiceInput();
    }
  }, [status, startVoiceInput, stopVoiceInput]);

  const handleConfirm = useCallback(() => {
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
        return wakeWordEnabled ? 'Wake Agent Active' : 'Ready';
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
        return wakeWordEnabled
          ? 'Say "Hey Agent" or tap orb to talk'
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
                  status === 'LISTENING'
                    ? theme.isDark ? 'rgba(239, 68, 68, 0.12)' : 'rgba(220, 38, 38, 0.10)'
                    : theme.surfaceElevated,
                borderColor:
                  status === 'LISTENING' ? theme.accentDanger : theme.cardBorder,
              },
            ]}
          >
            <View
              style={[
                styles.micDot,
                {
                  backgroundColor:
                    status === 'LISTENING' ? theme.accentDanger : theme.accentSecondary,
                },
              ]}
            />
            <Text
              style={[
                styles.micPrivacyText,
                {
                  color:
                    status === 'LISTENING' ? theme.accentDanger : theme.textSecondary,
                },
              ]}
            >
              {status === 'LISTENING'
                ? '● Microphone active (On-device)'
                : 'Microphone inactive'}
            </Text>
          </View>

          <Text style={[styles.statusTitle, { color: theme.textPrimary }]}>
            {getStatusLabel()}
          </Text>

          <Text style={[styles.hintSubtitle, { color: theme.textSecondary }]}>
            {getHintLabel()}
          </Text>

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
        </View>

        {/* Wake Word Status Card */}
        <View
          style={[
            styles.wakeCard,
            {
              backgroundColor: theme.card,
              borderColor: theme.cardBorder,
            },
          ]}
        >
          <View style={styles.wakeLeft}>
            <View
              style={[
                styles.wakeIconBg,
                {
                  backgroundColor: wakeWordEnabled
                    ? theme.isDark ? 'rgba(16, 185, 129, 0.15)' : 'rgba(5, 150, 105, 0.12)'
                    : theme.surfaceElevated,
                },
              ]}
            >
              <AppIcon
                name={wakeWordEnabled ? 'mic' : 'mic-off'}
                size={18}
                color={wakeWordEnabled ? theme.accentSecondary : theme.textMuted}
              />
            </View>
            <View style={styles.wakeTextCol}>
              <View style={styles.wakeStatusRow}>
                <View
                  style={[
                    styles.indicatorDot,
                    {
                      backgroundColor: wakeWordEnabled ? theme.accentSecondary : theme.textMuted,
                    },
                  ]}
                />
                <Text style={[styles.wakeTitle, { color: theme.textPrimary }]}>
                  {wakeWordEnabled ? 'Wake word: ON' : 'Wake word: OFF'}
                </Text>
              </View>
              <Text style={[styles.wakeSub, { color: theme.textSecondary }]}>
                {wakeWordEnabled
                  ? 'Listening for "Hey Agent"'
                  : 'Voice activation paused'}
              </Text>
            </View>
          </View>

          <Switch
            value={wakeWordEnabled}
            onValueChange={handleToggleWakeWord}
            trackColor={{
              false: theme.surfaceElevated,
              true: theme.accentPrimary,
            }}
            thumbColor="#FFFFFF"
          />
        </View>

        {/* Privacy Assurance Footnote */}
        <View style={styles.privacyFootnote}>
          <AppIcon name="shield" size={14} color={theme.accentSecondary} />
          <Text style={[styles.privacyFootnoteText, { color: theme.textMuted }]}>
            Private by design • 100% on-device • 0 KB network egress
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
  responseText: {
    ...Typography.body,
    textAlign: 'center',
    lineHeight: 22,
  },
  wakeCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: DesignTokens.spacing.lg,
    borderRadius: DesignTokens.borderRadius.lg,
    borderWidth: 1,
    marginTop: DesignTokens.spacing.md,
  },
  wakeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  wakeIconBg: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: DesignTokens.spacing.md,
  },
  wakeTextCol: {
    flex: 1,
  },
  wakeStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  indicatorDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  wakeTitle: {
    ...Typography.bodyMedium,
    fontWeight: '600',
  },
  wakeSub: {
    ...Typography.smallMeta,
    marginTop: 2,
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
});
