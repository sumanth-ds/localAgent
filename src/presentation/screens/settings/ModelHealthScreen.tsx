import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { SettingsScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useTheme, SettingsTypography } from '../../../constants/DesignTokens';

interface ModelHealthScreenProps { onBack: () => void; }

export const ModelHealthScreen: React.FC<ModelHealthScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { modelAvailability, modelStatus, activeModelName, lastInferenceLatencyMs, lastError, recoverySuggestion, healthCheckResponse, healthCheckPassed, isHealthChecking, runHealthCheck } = useLLMHealthStore();
  const ready = modelStatus === 'Ready';
  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader title="Model status" subtitle="Check that your local AI is ready" onBack={onBack} />
      <SettingsScrollView>
        <SettingsSection title="AI model">
          <SettingsRow icon="cpu" title={activeModelName || 'Local model'} description={modelAvailability === 'Installed' ? 'Available on this device' : 'Download the model to get started'} value={ready ? 'Ready' : modelStatus} last />
        </SettingsSection>
        <SettingsSection title="Response speed">
          <SettingsRow icon="zap" title="Last reply" value={lastInferenceLatencyMs !== null ? `${lastInferenceLatencyMs} ms` : 'Not measured'} last />
        </SettingsSection>
        <SettingsSection title="Troubleshooting">
          <SettingsRow icon="activity" title={isHealthChecking ? 'Checking model…' : 'Check model'} description="Run a short response check on this device" onPress={runHealthCheck} right={isHealthChecking ? <ActivityIndicator color={theme.accentPrimary} /> : <Text style={[styles.action, { color: theme.accentPrimary }]}>Check</Text>} last={!lastError && !healthCheckResponse} />
          {healthCheckResponse ? <SettingsRow title={healthCheckPassed ? 'Everything is working' : 'Check did not pass'} description={healthCheckResponse} danger={!healthCheckPassed} last={!lastError} /> : null}
          {lastError ? <SettingsRow icon="alert" title="Model error" description={`${lastError}${recoverySuggestion ? ` ${recoverySuggestion}` : ''}`} danger last /> : null}
        </SettingsSection>
      </SettingsScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  action: {
    ...SettingsTypography.actionText,
  },
});
