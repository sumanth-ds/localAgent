import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Switch } from 'react-native';
import { VoiceOrb } from '../components/VoiceOrb';
import { SimulationModeBanner } from '../components/SimulationModeBanner';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { UndoSnackbar } from '../components/UndoSnackbar';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { AudioPipeline } from '../../engine/voice/AudioPipeline';
import { WakeWordEngine } from '../../engine/voice/WakeWordEngine';
import { DesignTokens, useTheme } from '../../constants/DesignTokens';
import type { ToolCallPayload } from '../../types/tools';

const orchestrator = new AIOrchestrator();
const audioPipeline = new AudioPipeline();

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
    };
  }, []);

  const handleWakeWordTriggered = async () => {
    setError(null);
    await audioPipeline.startCapture();
    setStatus('LISTENING');

    setTimeout(async () => {
      audioPipeline.stopCapture();
      await orchestrator.processUtterance('What is my device battery level?');
    }, 2200);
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
    // Check if high-risk command to show confirmation modal
    if (cmd.toLowerCase().includes('delete') || cmd.toLowerCase().includes('purge')) {
      setPendingToolCall({
        tool: 'delete_calendar_event',
        params: { eventId: 'event-901', reason: 'User requested deletion' },
      });
      setConfirmModalVisible(true);
      return;
    }

    await audioPipeline.startCapture();
    setStatus('LISTENING');

    setTimeout(async () => {
      audioPipeline.stopCapture();
      await orchestrator.processUtterance(cmd);

      // Trigger undo snackbar for reversible actions
      if (cmd.toLowerCase().includes('alarm') || cmd.toLowerCase().includes('torch')) {
        setUndoMessage(`Executed: ${cmd}. Tap to undo.`);
        setUndoVisible(true);
      }
    }, 1200);
  };

  const handleMicToggle = async () => {
    setError(null);
    if (status === 'LISTENING') {
      audioPipeline.stopCapture();
      setStatus('IDLE');
    } else {
      if (wakeWordRef.current) {
        await wakeWordRef.current.checkAndRequestPermission();
      }
      await audioPipeline.startCapture();
      setStatus('LISTENING');
      setTimeout(async () => {
        audioPipeline.stopCapture();
        await orchestrator.processUtterance('What is my gate access code?');
      }, 2000);
    }
  };

  return (
    <View style={[styles.outer, { backgroundColor: theme.background }]}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <SimulationModeBanner />

        <View style={styles.header}>
          <Text style={[styles.appTitle, { color: theme.textPrimary }]}>Private Voice Agent</Text>
          <Text style={[styles.privacyBadge, { color: theme.accentSecondary }]}>🟢 OFFLINE | 0 B EGRESS</Text>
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
                {wakeWordEnabled ? '🟢 Listening continuously on-device' : '⚪ Wake-word detection disabled'}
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
              <Text style={[styles.wakeWordTestBtnText, { color: theme.accentPrimary }]}>🗣️ Test "Hey Agent" Wake-Up</Text>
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
            <Text style={[styles.chipText, { color: theme.textPrimary }]}>⏰ Set an alarm for 7:30 AM</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.chip, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
            onPress={() => handleSimulateCommand('Check device battery status')}
          >
            <Text style={[styles.chipText, { color: theme.textPrimary }]}>🔋 Check device battery status</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.chip, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
            onPress={() => handleSimulateCommand('Turn on the flashlight')}
          >
            <Text style={[styles.chipText, { color: theme.textPrimary }]}>🔦 Turn on the flashlight</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.chip, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
            onPress={() => handleSimulateCommand('Remember that my gate code is 4821')}
          >
            <Text style={[styles.chipText, { color: theme.textPrimary }]}>🧠 Remember that my gate code is 4821</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.chip, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
            onPress={() => handleSimulateCommand('What is my gate code?')}
          >
            <Text style={[styles.chipText, { color: theme.textPrimary }]}>🔍 What is my gate code?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.chip, styles.chipDanger]}
            onPress={() => handleSimulateCommand('Delete calendar event')}
          >
            <Text style={[styles.chipText, { color: theme.textPrimary }]}>⚠️ Delete calendar event (Tier 3 Modal)</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Floating Microphone Action Button */}
      <View style={styles.micDock}>
        <TouchableOpacity
          style={[styles.micButton, { backgroundColor: theme.accentPrimary }, status === 'LISTENING' && styles.micButtonActive]}
          onPress={handleMicToggle}
        >
          <Text style={styles.micButtonIcon}>{status === 'LISTENING' ? '⏹️' : '🎙️'}</Text>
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
  appTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: DesignTokens.colors.textPrimary,
  },
  privacyBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: DesignTokens.colors.success,
    marginTop: 4,
  },
  orbWrapper: {
    alignItems: 'center',
    marginVertical: 18,
  },
  responseContainer: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 12,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    minHeight: 80,
  },
  responseLabel: {
    color: DesignTokens.colors.accentPrimary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  responseText: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 15,
    lineHeight: 22,
  },
  wakeWordCard: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    marginHorizontal: 16,
    marginTop: 14,
    padding: 14,
    borderRadius: 12,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
  },
  wakeWordHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  wakeWordTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: DesignTokens.colors.textPrimary,
  },
  wakeWordSubtitle: {
    fontSize: 12,
    color: DesignTokens.colors.textMuted,
    marginTop: 2,
  },
  wakeWordTestBtn: {
    marginTop: 10,
    backgroundColor: 'rgba(99, 102, 241, 0.15)',
    borderColor: DesignTokens.colors.accentPrimary,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  wakeWordTestBtnText: {
    color: DesignTokens.colors.accentPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  quickCommands: {
    marginHorizontal: 16,
    marginTop: 18,
  },
  quickLabel: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  chip: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    marginBottom: 8,
  },
  chipDanger: {
    borderColor: 'rgba(239, 68, 68, 0.4)',
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
  },
  chipText: {
    color: DesignTokens.colors.textPrimary,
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
  micButtonIcon: {
    fontSize: 28,
  },
});
