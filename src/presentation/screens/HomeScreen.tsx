import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { VoiceOrb } from '../components/VoiceOrb';
import { SimulationModeBanner } from '../components/SimulationModeBanner';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { UndoSnackbar } from '../components/UndoSnackbar';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { AudioPipeline } from '../../engine/voice/AudioPipeline';
import { DesignTokens } from '../../constants/DesignTokens';
import type { ToolCallPayload } from '../../types/tools';

const orchestrator = new AIOrchestrator();
const audioPipeline = new AudioPipeline();

export const HomeScreen: React.FC = () => {
  const { status, streamingResponse, activeToolName, error, setError, setStatus } = useVoiceSessionStore();
  const { rmsLevel } = useAudioVisualizerStore();

  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [pendingToolCall, setPendingToolCall] = useState<ToolCallPayload | null>(null);
  const [undoVisible, setUndoVisible] = useState(false);
  const [undoMessage, setUndoMessage] = useState('');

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
      await audioPipeline.startCapture();
      setStatus('LISTENING');
      setTimeout(async () => {
        audioPipeline.stopCapture();
        await orchestrator.processUtterance('What is my gate access code?');
      }, 2000);
    }
  };

  return (
    <View style={styles.outer}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <SimulationModeBanner />

        <View style={styles.header}>
          <Text style={styles.appTitle}>Private Voice Agent</Text>
          <Text style={styles.privacyBadge}>🟢 OFFLINE | 0 B EGRESS</Text>
        </View>

        <View style={styles.orbWrapper}>
          <VoiceOrb status={status} rmsLevel={rmsLevel} />
        </View>

        <View style={styles.responseContainer}>
          <Text style={[styles.responseLabel, status === 'ERROR' && { color: DesignTokens.colors.error }]}>
            {activeToolName ? `Executing ${activeToolName}...` : status}
          </Text>
          <Text style={styles.responseText}>
            {status === 'ERROR' && error ? error : (streamingResponse || 'Say "Hey Agent" or tap a sample query below.')}
          </Text>
          {status === 'ERROR' && (
            <TouchableOpacity onPress={() => setError(null)} style={{ marginTop: 8, alignSelf: 'center' }}>
              <Text style={{ color: DesignTokens.colors.accentPrimary, fontSize: 13, fontWeight: '600' }}>Tap to clear error</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.quickCommands}>
          <Text style={styles.quickLabel}>Sample Offline Voice Commands:</Text>
          <TouchableOpacity
            style={styles.chip}
            onPress={() => handleSimulateCommand('Set an alarm for 7:30 AM')}
          >
            <Text style={styles.chipText}>⏰ Set an alarm for 7:30 AM</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.chip}
            onPress={() => handleSimulateCommand('Remember that my gate code is 4821')}
          >
            <Text style={styles.chipText}>🧠 Remember that my gate code is 4821</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.chip}
            onPress={() => handleSimulateCommand('What is my gate code?')}
          >
            <Text style={styles.chipText}>🔍 What is my gate code?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.chip}
            onPress={() => handleSimulateCommand('Check device battery status')}
          >
            <Text style={styles.chipText}>🔋 Check device battery status</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.chip}
            onPress={() => handleSimulateCommand('Turn on the flashlight')}
          >
            <Text style={styles.chipText}>🔦 Turn on the flashlight</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.chip, styles.chipDanger]}
            onPress={() => handleSimulateCommand('Delete calendar event')}
          >
            <Text style={styles.chipText}>⚠️ Delete calendar event (Tier 3 Modal)</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Floating Microphone Action Button */}
      <View style={styles.micDock}>
        <TouchableOpacity
          style={[styles.micButton, status === 'LISTENING' && styles.micButtonActive]}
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
          useVoiceSessionStore.getState().appendStreamingResponse('Reversible action was undone.');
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
    paddingBottom: 100,
  },
  header: {
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  appTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: DesignTokens.colors.textPrimary,
  },
  privacyBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: DesignTokens.colors.accentSecondary,
    marginTop: 4,
    letterSpacing: 1,
  },
  orbWrapper: {
    alignItems: 'center',
    marginVertical: 20,
  },
  responseContainer: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: DesignTokens.colors.borderDark,
    minHeight: 85,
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
  quickCommands: {
    marginTop: 20,
    marginHorizontal: 16,
  },
  quickLabel: {
    color: DesignTokens.colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 10,
  },
  chip: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    borderColor: DesignTokens.colors.borderDark,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 20,
    marginBottom: 8,
  },
  chipDanger: {
    borderColor: DesignTokens.colors.accentWarning,
  },
  chipText: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 13,
  },
  micDock: {
    position: 'absolute',
    bottom: 16,
    alignSelf: 'center',
  },
  micButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: DesignTokens.colors.accentPrimary,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#6366F1',
    shadowOpacity: 0.5,
    shadowRadius: 12,
  },
  micButtonActive: {
    backgroundColor: DesignTokens.colors.accentDanger,
  },
  micButtonIcon: {
    fontSize: 26,
  },
});
