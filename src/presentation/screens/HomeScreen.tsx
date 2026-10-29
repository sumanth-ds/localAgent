import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { VoiceOrb } from '../components/VoiceOrb';
import { SimulationModeBanner } from '../components/SimulationModeBanner';
import { useVoiceSessionStore } from '../../state/useVoiceSessionStore';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import { DesignTokens } from '../../constants/DesignTokens';

const orchestrator = new AIOrchestrator();

export const HomeScreen: React.FC = () => {
  const { status, streamingResponse, activeToolName } = useVoiceSessionStore();
  const { rmsLevel } = useAudioVisualizerStore();

  const handleSimulateCommand = (cmd: string) => {
    orchestrator.processUtterance(cmd);
  };

  return (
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
        <Text style={styles.responseLabel}>
          {activeToolName ? `Executing ${activeToolName}...` : status}
        </Text>
        <Text style={styles.responseText}>
          {streamingResponse || 'Say "Hey Agent" or tap a sample query below.'}
        </Text>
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
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DesignTokens.colors.backgroundDark,
  },
  content: {
    paddingBottom: 40,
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
    marginVertical: 24,
  },
  responseContainer: {
    backgroundColor: DesignTokens.colors.surfaceDark,
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: DesignTokens.colors.borderDark,
    minHeight: 90,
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
    marginTop: 24,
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
  chipText: {
    color: DesignTokens.colors.textPrimary,
    fontSize: 13,
  },
});
