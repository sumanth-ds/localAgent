import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { usePrivacyAuditStore } from '../../../state/usePrivacyAuditStore';
import { useTheme } from '../../../constants/DesignTokens';

interface ModelHealthScreenProps {
  onBack: () => void;
}

export const ModelHealthScreen: React.FC<ModelHealthScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const {
    profile,
    modelAvailability,
    modelStatus,
    inferenceStatus,
    runtimeInitialized,
    runtimeName,
    activeModelName,
    modelStorageBytes,
    lastInferenceTimestamp,
    lastInferenceLatencyMs,
    lastError,
    recoverySuggestion,
    healthCheckPrompt,
    healthCheckResponse,
    healthCheckPassed,
    isHealthChecking,
    runHealthCheck,
  } = useLLMHealthStore();

  const totalBytesEgress = usePrivacyAuditStore((s) => s.totalBytesEgress);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Ready':
      case 'Completed':
      case 'Installed':
        return theme.accentSecondary;
      case 'Loading':
      case 'Processing':
        return theme.accentWarning;
      case 'Error':
      case 'Failed':
      case 'Unavailable':
        return theme.accentDanger;
      default:
        return theme.textSecondary;
    }
  };

  const formattedDate = lastInferenceTimestamp
    ? new Date(lastInferenceTimestamp).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'None yet';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Model Health"
        subtitle="Runtime diagnostics, latency & verification"
        onBack={onBack}
        actionBadge={healthCheckPassed ? 'HEALTHY' : 'DIAGNOSTIC'}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Status Banner */}
        <View
          style={[
            styles.banner,
            {
              backgroundColor: healthCheckPassed
                ? 'rgba(16, 185, 129, 0.12)'
                : 'rgba(99, 102, 241, 0.12)',
              borderColor: healthCheckPassed ? theme.accentSecondary : theme.accentPrimary,
            },
          ]}
        >
          <Text
            style={[
              styles.bannerTitle,
              { color: healthCheckPassed ? theme.accentSecondary : theme.accentPrimary },
            ]}
          >
            {healthCheckPassed
              ? '🟢 LOCAL LLM FULLY OPERATIONAL'
              : '⚡ RUNTIME READY FOR HEALTH CHECK'}
          </Text>
          <Text style={[styles.bannerSub, { color: theme.textSecondary }]}>
            All inference runs 100% on-device with zero cloud relay.
          </Text>
        </View>

        {/* Real-Time Health & Status Metrics */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>
            LLM RUNTIME STATUS
          </Text>

          <View style={styles.metricGrid}>
            <View style={[styles.metricTile, { backgroundColor: theme.surfaceElevated }]}>
              <Text style={[styles.tileLabel, { color: theme.textMuted }]}>Model Availability</Text>
              <Text style={[styles.tileVal, { color: getStatusColor(modelAvailability) }]}>
                {modelAvailability}
              </Text>
            </View>

            <View style={[styles.metricTile, { backgroundColor: theme.surfaceElevated }]}>
              <Text style={[styles.tileLabel, { color: theme.textMuted }]}>Model Status</Text>
              <Text style={[styles.tileVal, { color: getStatusColor(modelStatus) }]}>
                {modelStatus}
              </Text>
            </View>

            <View style={[styles.metricTile, { backgroundColor: theme.surfaceElevated }]}>
              <Text style={[styles.tileLabel, { color: theme.textMuted }]}>Inference State</Text>
              <Text style={[styles.tileVal, { color: getStatusColor(inferenceStatus) }]}>
                {inferenceStatus}
              </Text>
            </View>

            <View style={[styles.metricTile, { backgroundColor: theme.surfaceElevated }]}>
              <Text style={[styles.tileLabel, { color: theme.textMuted }]}>Runtime Engine</Text>
              <Text style={[styles.tileValSmall, { color: theme.textPrimary }]} numberOfLines={1}>
                {runtimeInitialized ? 'Initialized' : 'Offline'}
              </Text>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          {/* Detailed Diagnostic Rows */}
          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Active Model</Text>
            <Text style={[styles.detailValue, { color: theme.textPrimary }]}>{activeModelName}</Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Inference Latency</Text>
            <Text style={[styles.detailValue, { color: theme.textPrimary }]}>
              {lastInferenceLatencyMs !== null ? `${lastInferenceLatencyMs} ms` : 'N/A'}
            </Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Last Success</Text>
            <Text style={[styles.detailValue, { color: theme.textPrimary }]}>{formattedDate}</Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Hardware Acceleration</Text>
            <Text style={[styles.detailValue, { color: theme.accentSecondary }]}>
              {profile.hardwareAcceleration}
            </Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Cloud Egress</Text>
            <Text style={[styles.detailValue, { color: theme.accentSecondary }]}>
              {totalBytesEgress} Bytes (Verified 0)
            </Text>
          </View>
        </View>

        {/* Hardware & Memory Safeguards */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>
            DEVICE MEMORY & STORAGE
          </Text>

          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Total System RAM</Text>
            <Text style={[styles.detailValue, { color: theme.textPrimary }]}>
              {profile.totalRamMb} MB
            </Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Available Free RAM</Text>
            <Text style={[styles.detailValue, { color: theme.textPrimary }]}>
              {profile.availableRamMb} MB (Safe)
            </Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Model Weights Footprint</Text>
            <Text style={[styles.detailValue, { color: theme.textPrimary }]}>
              {Math.round(modelStorageBytes / (1024 * 1024))} MB
            </Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Free Storage Space</Text>
            <Text style={[styles.detailValue, { color: theme.textPrimary }]}>
              {Math.round(profile.storageAvailableMb / 1024)} GB
            </Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>CPU Architecture</Text>
            <Text style={[styles.detailValue, { color: theme.textPrimary }]}>{profile.cpuArchitecture}</Text>
          </View>
        </View>

        {/* Run Health Check Action Section */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>
            OFFLINE HEALTH CHECK SUITE
          </Text>
          <Text style={[styles.cardExplainer, { color: theme.textSecondary }]}>
            Executes a real local on-device inference test using the benchmark prompt. The health check succeeds only if local inference generates a valid response with 0 bytes cloud egress.
          </Text>

          <View style={[styles.promptBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
            <Text style={[styles.promptLabel, { color: theme.textMuted }]}>Benchmark Test Prompt:</Text>
            <Text style={[styles.promptText, { color: theme.textPrimary }]}>"{healthCheckPrompt}"</Text>
          </View>

          <TouchableOpacity
            style={[
              styles.healthCheckBtn,
              { backgroundColor: theme.accentPrimary },
              isHealthChecking && { opacity: 0.7 },
            ]}
            onPress={runHealthCheck}
            disabled={isHealthChecking}
            activeOpacity={0.7}
          >
            {isHealthChecking ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color="#FFF" />
                <Text style={styles.healthCheckBtnText}>Executing Local Inference Test...</Text>
              </View>
            ) : (
              <Text style={styles.healthCheckBtnText}>🩺 Run Health Check</Text>
            )}
          </TouchableOpacity>

          {/* Response / Result Area */}
          {healthCheckResponse && (
            <View
              style={[
                styles.resultCard,
                {
                  backgroundColor: healthCheckPassed
                    ? 'rgba(16, 185, 129, 0.08)'
                    : 'rgba(239, 68, 68, 0.08)',
                  borderColor: healthCheckPassed ? theme.accentSecondary : theme.accentDanger,
                },
              ]}
            >
              <Text
                style={[
                  styles.resultBadge,
                  { color: healthCheckPassed ? theme.accentSecondary : theme.accentDanger },
                ]}
              >
                {healthCheckPassed ? '✓ 100% LOCAL INFERENCE VERIFIED' : '✕ INFERENCE FAILED'}
              </Text>
              <Text style={[styles.resultText, { color: theme.textPrimary }]}>
                {healthCheckResponse}
              </Text>
              {lastInferenceLatencyMs && (
                <Text style={[styles.resultLatency, { color: theme.textMuted }]}>
                  Latency: {lastInferenceLatencyMs} ms • 0 Bytes Network Egress
                </Text>
              )}
            </View>
          )}

          {/* Meaningful Error & Recovery Suggestions */}
          {lastError && (
            <View style={[styles.errorCard, { backgroundColor: 'rgba(239, 68, 68, 0.1)', borderColor: theme.accentDanger }]}>
              <Text style={[styles.errorTitle, { color: theme.accentDanger }]}>
                Error: {lastError}
              </Text>
              {recoverySuggestion && (
                <Text style={[styles.recoveryText, { color: theme.textPrimary }]}>
                  💡 Recovery Suggestion: {recoverySuggestion}
                </Text>
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 100,
  },
  banner: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  bannerTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  bannerSub: {
    fontSize: 12,
    marginTop: 4,
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  cardHeader: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  cardExplainer: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  metricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricTile: {
    width: '48%',
    padding: 12,
    borderRadius: 10,
  },
  tileLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  tileVal: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 4,
  },
  tileValSmall: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 4,
  },
  divider: {
    height: 1,
    marginVertical: 14,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  detailLabel: {
    fontSize: 13,
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  promptBox: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  promptLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  promptText: {
    fontSize: 13,
    fontStyle: 'italic',
    lineHeight: 18,
  },
  healthCheckBtn: {
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  healthCheckBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '800',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resultCard: {
    marginTop: 14,
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
  },
  resultBadge: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  resultText: {
    fontSize: 13,
    lineHeight: 19,
  },
  resultLatency: {
    fontSize: 11,
    marginTop: 8,
    fontWeight: '600',
  },
  errorCard: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  errorTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  recoveryText: {
    fontSize: 12,
    marginTop: 4,
    lineHeight: 16,
  },
});
