import React from 'react';
import { ActivityIndicator, Text, View, StyleSheet } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useTheme, SettingsTypography } from '../../../shared/theme';
import { SettingsRow, SettingsSection } from './SettingsList';
import { useAboutSettings } from '../../../features/settings/hooks/useAboutSettings';
import { getCurrentAppVersion } from '../../../engine/updates/ReleaseUpdateService';

interface AboutSettingsScreenProps {
  onBack: () => void;
  onOpenAppUpdate?: () => void;
}

export const AboutSettingsScreen: React.FC<AboutSettingsScreenProps> = ({
  onBack,
  onOpenAppUpdate,
}) => {
  const theme = useTheme();
  const currentVersion = getCurrentAppVersion();
  const {
    profile,
    hwInfo,
    runtimeName,
    activeBackend,
    backendName,
    lastTokensPerSecond,
    benchmarks,
    isBenchmarking,
    runBenchmark,
    totalRamGb,
    totalStorageGb,
    hasGpuBackend,
    gpuStatus,
    deviceDisplayName,
    hasNpu,
    osDisplayName,
  } = useAboutSettings();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="About"
        subtitle="App information, device hardware, and AI telemetry"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Subgroup 1: Application Information */}
        <SettingsSection title="Application">
          <SettingsRow
            icon="info"
            title="Private AI Assistant"
            value="100% Offline"
          />
          <SettingsRow
            icon="shield"
            title="Privacy Architecture"
            value="Zero Cloud Egress"
          />
          <SettingsRow
            icon="download"
            title="App Updates"
            description="Download the latest signed release APK"
            value={`v${currentVersion}`}
            onPress={onOpenAppUpdate}
            last
          />
        </SettingsSection>

        {/* Subgroup 2: Device & System Specifications */}
        <SettingsSection title="Device & System">
          <SettingsRow
            icon="info"
            title="Device Model"
            value={deviceDisplayName}
          />
          <SettingsRow
            icon="shield"
            title="Operating System"
            value={osDisplayName}
          />
          <SettingsRow
            icon="database"
            title="System RAM"
            value={totalRamGb !== null ? `${totalRamGb} GB` : '-'}
          />
          <SettingsRow
            icon="hard-drive"
            title="Internal Storage"
            value={totalStorageGb !== null ? `${totalStorageGb} GB` : '-'}
          />
          <SettingsRow
            icon="sparkles"
            title="Hardware Tier"
            value={profile.recommendedHardwareTier ? `${profile.recommendedHardwareTier} Tier` : '-'}
            last
          />
        </SettingsSection>

        {/* Subgroup 3: Processor & Hardware Acceleration */}
        <SettingsSection title="Hardware Acceleration">
          <SettingsRow
            icon="cpu"
            title="Processor / SoC"
            value={profile.socModel || profile.cpuArchitecture || '-'}
          />
          <SettingsRow
            icon="zap"
            title="Physical GPU"
            value={hwInfo?.physicalGpuName || 'Not identified'}
          />
          {hwInfo?.physicalGpuName && !hasGpuBackend && (
            <SettingsRow
              icon="info"
              title="GPU Acceleration Status"
              value={gpuStatus.label}
            />
          )}
          <SettingsRow
            icon="activity"
            title="NPU Subsystem"
            value={hasNpu ? 'Detected (Hexagon HTP)' : 'Not detected'}
            last
          />
        </SettingsSection>

        {/* Subgroup 4: Inference Engine & Benchmarking */}
        <SettingsSection title="AI Inference Telemetry">
          <SettingsRow
            icon="zap"
            title="Active Acceleration"
            value={backendName || activeBackend}
          />
          <SettingsRow
            icon="cpu"
            title="Inference Runtime"
            value={runtimeName || 'Local GGUF'}
          />
          <SettingsRow
            icon="activity"
            title="Speed & Latency"
            value={lastTokensPerSecond ? `${lastTokensPerSecond} tok/s` : 'Ready'}
          />
          <SettingsRow
            icon="zap"
            title={isBenchmarking ? 'Measuring backends…' : 'Benchmark Backends'}
            onPress={isBenchmarking ? undefined : runBenchmark}
            right={
              isBenchmarking ? (
                <ActivityIndicator color={theme.accentPrimary} />
              ) : (
                <Text style={[styles.action, { color: theme.accentPrimary }]}>Run</Text>
              )
            }
            last={Object.keys(benchmarks).length === 0}
          />
          {Object.entries(benchmarks).map(([backend, result], index, results) => (
            <SettingsRow
              key={backend}
              title={result.name}
              value={result.isStable ? `${result.tokensPerSecond} tok/s` : 'Unavailable'}
              last={index === results.length - 1}
            />
          ))}
        </SettingsSection>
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
  action: {
    ...SettingsTypography.actionText,
  },
});
