import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SettingsScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { usePrivacyAuditStore } from '../../../state/usePrivacyAuditStore';
import { useTheme } from '../../../constants/DesignTokens';

interface ModelHealthScreenProps { onBack: () => void; }
export const ModelHealthScreen: React.FC<ModelHealthScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { profile, modelAvailability, modelStatus, inferenceStatus, runtimeInitialized, runtimeName, activeModelName, modelStorageBytes, lastInferenceTimestamp, lastInferenceLatencyMs, lastError, recoverySuggestion, healthCheckPrompt, healthCheckResponse, healthCheckPassed, isHealthChecking, runHealthCheck } = useLLMHealthStore();
  const totalBytesEgress = usePrivacyAuditStore((state) => state.totalBytesEgress);
  const statusColor = (status: string) => ['Ready', 'Completed', 'Installed'].includes(status) ? theme.accentSecondary : ['Loading', 'Processing'].includes(status) ? theme.accentWarning : ['Error', 'Failed', 'Unavailable', 'Not Installed'].includes(status) ? theme.accentDanger : theme.textSecondary;
  const lastSuccess = lastInferenceTimestamp ? new Date(lastInferenceTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Not yet';
  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader title="Model status" subtitle="Model and device health" onBack={onBack} />
      <SettingsScrollView>
        <SettingsSection title="Model">
          <SettingsRow icon="cpu" title="Model availability" value={modelAvailability} right={<Text style={{ color: statusColor(modelAvailability), fontSize: 13 }}>{modelAvailability}</Text>} />
          <SettingsRow title="Load status" value={modelStatus} right={<Text style={{ color: statusColor(modelStatus), fontSize: 13 }}>{modelStatus}</Text>} />
          <SettingsRow title="Inference" value={inferenceStatus} right={<Text style={{ color: statusColor(inferenceStatus), fontSize: 13 }}>{inferenceStatus}</Text>} />
          <SettingsRow title="Runtime" description={runtimeName} value={runtimeInitialized ? 'Loaded' : 'Not loaded'} />
          <SettingsRow title="Active model" value={activeModelName} />
          <SettingsRow title="Last response time" value={lastInferenceLatencyMs !== null ? `${lastInferenceLatencyMs} ms` : 'Not measured'} />
          <SettingsRow title="Last successful run" value={lastSuccess} />
          <SettingsRow title="Network activity" description="Recorded assistant network egress" value={`${totalBytesEgress} bytes`} last />
        </SettingsSection>
        <SettingsSection title="Device">
          <SettingsRow title="Available memory" value={`${profile.availableRamMb} MB RAM`} />
          <SettingsRow title="Model storage" value={`${Math.round(modelStorageBytes / (1024 * 1024))} MB`} />
          <SettingsRow title="Free storage" value={`${Math.round(profile.storageAvailableMb / 1024)} GB`} />
          <SettingsRow title="Processor" value={profile.cpuArchitecture} />
          <SettingsRow title="Acceleration" value={profile.hardwareAcceleration} last />
        </SettingsSection>
        <SettingsSection title="Check the model">
          <SettingsRow icon="activity" title="Local health check" description={healthCheckPrompt} />
          <SettingsRow title={isHealthChecking ? 'Checking…' : 'Run health check'} description="Sends a short prompt to the local model" onPress={runHealthCheck} right={isHealthChecking ? <ActivityIndicator color={theme.accentPrimary} /> : <Text style={[styles.action, { color: theme.accentPrimary }]}>Run</Text>} />
          {healthCheckResponse ? <SettingsRow title={healthCheckPassed ? 'Check passed' : 'Check failed'} description={healthCheckResponse} right={<Text style={{ color: healthCheckPassed ? theme.accentSecondary : theme.accentDanger }}>{healthCheckPassed ? 'Passed' : 'Failed'}</Text>} /> : null}
          {lastError ? <SettingsRow title="Help" description={`${lastError}${recoverySuggestion ? ` ${recoverySuggestion}` : ''}`} danger last /> : null}
        </SettingsSection>
      </SettingsScrollView>
    </View>
  );
};

const styles = StyleSheet.create({ container: { flex: 1 }, action: { fontSize: 13, fontWeight: '700' } });
