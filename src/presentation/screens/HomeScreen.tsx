import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Switch } from 'react-native';
import { VoiceOrb } from '../components/VoiceOrb';
import { SimulationModeBanner } from '../components/SimulationModeBanner';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { UndoSnackbar } from '../components/UndoSnackbar';
import { AppIcon } from '../components/AppIcon';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { WakeWordEngine } from '../../engine/voice/WakeWordEngine';
import { NativeSpeechEngine } from '../../engine/voice/NativeSpeechEngine';
import { DesignTokens, useTheme } from '../../constants/DesignTokens';
import { Typography } from '../../constants/Typography';
import type { ToolCallPayload } from '../../types/tools';

const orchestrator = new AIOrchestrator();

export const HomeScreen: React.FC = () => {
  const theme = useTheme();
  const { status, streamingResponse, activeToolName, error, setError, setStatus } = useVoiceSessionStore();
  const { rmsLevel } = useAudioVisualizerStore();

  const [wakeWordEnabled, setWakeWordEnabled] = useState(true);
  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [pendingToolCall, setPendingToolCall] = useState<ToolCallPayload | null>(null);
  const [undoVisible, setUndoVisible] = useState(false);
  const [undoMessage, setUndoMessage] = useState('');

  const wakeWordRef = useRef<WakeWordEngine | null>(null);

  // Initialize WakeWordEngine
  useEffect(() => {
    const engine = new WakeWordEngine(() => {
      handleWakeWordTriggered();
    });
    wakeWordRef.current = engine;

    if (wakeWordEnabled) {
      engine.startListening().catch((e) => console.warn('WakeWord start error:', e));
    }

    return () => {
      engine.stopListening().catch(() => {});
      NativeSpeechEngine.getInstance().stopListening().catch(() => {});
    };
  }, []);

  const startVoiceInput = async () => {
    setError(null);
    const speechEngine = NativeSpeechEngine.getInstance();
    speechEngine.setCallbacks({
      onStateChange: (st) => {
        if (st === 'RECORDING' || st === 'LISTENING') {
          setStatus('LISTENING');
        } else if (st === 'PROCESSING') {
          setStatus('THINKING');
        }
      },
      onPartialResult: (partialText) => {
        useVoiceSessionStore.getState().setStreamingResponse(partialText);
      },
      onFinalResult: async (finalText) => {
        if (finalText && finalText.trim()) {
          useVoiceSessionStore.getState().setStreamingResponse(finalText);
          await orchestrator.processUtterance(finalText.trim());
        } else {
          setStatus('IDLE');
        }
      },
      onError: (err) => {
        // Soft errors (no speech detected, no match) just return to idle — do NOT show error state
        if (err.toLowerCase().includes('no speech') || err.toLowerCase().includes('no match')) {
          setStatus('IDLE');
          useVoiceSessionStore.getState().setStreamingResponse('');
        } else {
          setError(err);
          setStatus('ERROR');
        }
      },
    });

    setStatus('LISTENING');
    useVoiceSessionStore.getState().setStreamingResponse('Listening... Speak now.');
    const ok = await speechEngine.startListening();
    if (!ok) {
      setStatus('IDLE');
    }
  };

  const stopVoiceInput = async () => {
    const speechEngine = NativeSpeechEngine.getInstance();
    await speechEngine.stopListening();
    setStatus('IDLE');
  };

  const handleWakeWordTriggered = async () => {
    await startVoiceInput();
  };

  const handleToggleWakeWord = async (val: boolean) => {
    setWakeWordEnabled(val);
    if (wakeWordRef.current) {
      if (val) {
        await wakeWordRef.current.startListening();
      } else {
        await wakeWordRef.current.stopListening();
      }
    }
  };

  const handleSimulateCommand = async (cmd: string) => {
    setError(null);
    if (cmd.toLowerCase().includes('delete') || cmd.toLowerCase().includes('purge')) {
      setPendingToolCall({
        tool: 'delete_calendar_event',
        params: { eventId: 'event-901', reason: 'User requested deletion' },
      });
      setConfirmModalVisible(true);
      return;
    }

    await orchestrator.processUtterance(cmd);

    if (cmd.toLowerCase().includes('alarm') || cmd.toLowerCase().includes('torch') || cmd.toLowerCase().includes('flashlight')) {
      setUndoMessage(`Executed: ${cmd}. Tap to undo.`);
      setUndoVisible(true);
    }
  };

  const handleMicToggle = async () => {
    setError(null);
    if (status === 'LISTENING') {
      await stopVoiceInput();
    } else {
      await startVoiceInput();
    }
  };

  return (
    <View style={[styles.outer, { backgroundColor: theme.background }]}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <SimulationModeBanner />

        <View style={styles.header}>
          <Text style={[styles.appTitle, { color: theme.textPrimary }]}>Private Voice Agent</Text>
          <View style={styles.badgeRow}>
            <AppIcon name="shield" size={13} color={theme.accentSecondary} />
            <Text style={[styles.privacyBadge, { color: theme.accentSecondary }]}>OFFLINE | 0 B CLOUD EGRESS</Text>
          </View>
        </View>

        <View style={styles.orbWrapper}>
          <VoiceOrb status={status} rmsLevel={rmsLevel} />
        </View>

        {/* Live Status and Response Box */}
        <View style={[styles.responseContainer, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.responseLabel, { color: status === 'ERROR' ? theme.accentDanger : theme.accentPrimary }]}>
            {activeToolName ? `Executing ${activeToolName}...` : status}
          </Text>
          <Text style={[styles.responseText, { color: theme.textPrimary }]}>
            {status === 'ERROR' && error ? error : (streamingResponse || 'Say "Hey Agent" or tap a sample query below.')}
          </Text>
          {status === 'ERROR' && (
            <TouchableOpacity onPress={() => setError(null)} style={{ marginTop: 8, alignSelf: 'center' }}>
              <Text style={{ color: theme.accentPrimary, fontSize: 13, fontWeight: '600' }}>Tap to clear error</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Hands-Free Wake-Word Card */}
        <View style={[styles.wakeWordCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <View style={styles.wakeWordHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.wakeWordTitle, { color: theme.textPrimary }]}>Wake Word: "Hey Agent"</Text>
              <Text style={[styles.wakeWordSubtitle, { color: theme.textMuted }]}>
                {wakeWordEnabled ? 'Listening continuously on-device' : 'Wake-word detection disabled'}
              </Text>
            </View>
            <Switch
              value={wakeWordEnabled}
              onValueChange={handleToggleWakeWord}
              thumbColor={wakeWordEnabled ? theme.accentPrimary : '#666'}
              trackColor={{ false: '#333', true: theme.activeTabBg }}
            />
          </View>

          {wakeWordEnabled && (
            <TouchableOpacity
              style={[styles.wakeWordTestBtn, { borderColor: theme.accentPrimary, backgroundColor: theme.activeTabBg }]}
              onPress={() => wakeWordRef.current?.triggerWake()}
            >
              <View style={styles.btnRow}>
                <AppIcon name="mic" size={15} color={theme.accentPrimary} />
                <Text style={[styles.wakeWordTestBtnText, { color: theme.accentPrimary }]}>Test "Hey Agent" Wake-Up</Text>
              </View>
            </TouchableOpacity>
          )}
        </View>

        {/* Quick Offline Voice Commands */}
        <View style={styles.quickCommands}>
          <Text style={[styles.quickLabel, { color: theme.textSecondary }]}>Sample Offline Voice Commands:</Text>

          <TouchableOpacity
            style={[styles.chip, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
            onPress={() => handleSimulateCommand('Set an alarm for 7:30 AM')}
          >
            <View style={styles.chipInner}>
              <AppIcon name="clock" size={16} color={theme.accentPrimary} />
              <Text style={[styles.chipText, { color: theme.textPrimary }]}>Set an alarm for 7:30 AM</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.chip, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
            onPress={() => handleSimulateCommand('Check device battery status')}
          >
            <View style={styles.chipInner}>
              <AppIcon name="battery" size={16} color={theme.accentPrimary} />
              <Text style={[styles.chipText, { color: theme.textPrimary }]}>Check device battery status</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.chip, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
            onPress={() => handleSimulateCommand('Turn on the flashlight')}
          >
            <View style={styles.chipInner}>
              <AppIcon name="zap" size={16} color={theme.accentPrimary} />
              <Text style={[styles.chipText, { color: theme.textPrimary }]}>Turn on the flashlight</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.chip, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
            onPress={() => handleSimulateCommand('Remember that my gate code is 4821')}
          >
            <View style={styles.chipInner}>
              <AppIcon name="brain" size={16} color={theme.accentPrimary} />
              <Text style={[styles.chipText, { color: theme.textPrimary }]}>Remember that my gate code is 4821</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.chip, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
            onPress={() => handleSimulateCommand('What is my gate code?')}
          >
            <View style={styles.chipInner}>
              <AppIcon name="search" size={16} color={theme.accentPrimary} />
              <Text style={[styles.chipText, { color: theme.textPrimary }]}>What is my gate code?</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.chip, styles.chipDanger]}
            onPress={() => handleSimulateCommand('Delete calendar event')}
          >
            <View style={styles.chipInner}>
              <AppIcon name="alert" size={16} color={theme.accentDanger} />
              <Text style={[styles.chipText, { color: theme.textPrimary }]}>Delete calendar event (Tier 3 Modal)</Text>
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Floating Microphone Action Button */}
      <View style={styles.micDock}>
        <TouchableOpacity
          style={[styles.micButton, { backgroundColor: theme.accentPrimary }, status === 'LISTENING' && styles.micButtonActive]}
          onPress={handleMicToggle}
          activeOpacity={0.8}
        >
          <AppIcon name={status === 'LISTENING' ? 'stop' : 'mic'} size={28} color="#FFFFFF" strokeWidth={2.2} />
        </TouchableOpacity>
      </View>

      {/* Tier 3 Interactive Confirmation Modal */}
      <ConfirmationModal
        visible={confirmModalVisible}
        toolCall={pendingToolCall}
        onConfirm={() => {
          setConfirmModalVisible(false);
          setPendingToolCall(null);
          useVoiceSessionStore.getState().appendStreamingResponse('High-risk action confirmed & executed.');
        }}
        onCancel={() => {
          setConfirmModalVisible(false);
          setPendingToolCall(null);
          useVoiceSessionStore.getState().appendStreamingResponse('Action rejected by user.');
        }}
      />

      {/* Tier 2 Reversible Action Undo Snackbar */}
      <UndoSnackbar
        visible={undoVisible}
        message={undoMessage}
        onUndo={() => {
          setUndoVisible(false);
          useVoiceSessionStore.getState().appendStreamingResponse('Action undone.');
        }}
        onDismiss={() => setUndoVisible(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    backgroundColor: DesignTokens.colors.backgroundDark,
  },
  container: {
    flex: 1,
  },
  content: {
    paddingBottom: 150,
  },
  header: {
    alignItems: 'center',
    marginTop: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  appTitle: {
    ...Typography.pageTitle,
  },
  privacyBadge: {
    ...Typography.statusBadge,
  },
  orbWrapper: {
    alignItems: 'center',
    marginVertical: 18,
  },
  responseContainer: {
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 80,
  },
  responseLabel: {
    ...Typography.statusBadge,
    marginBottom: 6,
  },
  responseText: {
    ...Typography.body,
    lineHeight: 22,
  },
  wakeWordCard: {
    marginHorizontal: 16,
    marginTop: 14,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  wakeWordHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  wakeWordTitle: {
    ...Typography.cardTitle,
  },
  wakeWordSubtitle: {
    ...Typography.caption,
    marginTop: 2,
  },
  wakeWordTestBtn: {
    marginTop: 10,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  wakeWordTestBtnText: {
    ...Typography.button,
    fontSize: 13,
  },
  quickCommands: {
    marginHorizontal: 16,
    marginTop: 18,
  },
  quickLabel: {
    ...Typography.caption,
    fontWeight: '600',
    marginBottom: 8,
  },
  chip: {
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    marginBottom: 8,
  },
  chipInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chipDanger: {
    borderColor: 'rgba(239, 68, 68, 0.4)',
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
  },
  chipText: {
    ...Typography.body,
    fontSize: 13,
  },
  micDock: {
    position: 'absolute',
    bottom: 84,
    alignSelf: 'center',
    zIndex: 10,
  },
  micButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: DesignTokens.colors.accentPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
    shadowColor: DesignTokens.colors.accentPrimary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
  },
  micButtonActive: {
    backgroundColor: DesignTokens.colors.error,
  },
});
