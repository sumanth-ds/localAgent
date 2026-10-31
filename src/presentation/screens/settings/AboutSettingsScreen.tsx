import React, { useEffect, useState } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsRow, SettingsSection } from './SettingsList';
import {
  DeviceCapabilityService,
  type DeviceHardwareProfile,
} from '../../../engine/ai/DeviceCapabilityService';
import {
  HardwareAccelerationDetector,
  type HardwareDetectionResult,
} from '../../../engine/ai/HardwareAccelerationDetector';

interface AboutSettingsScreenProps {
  onBack: () => void;
}

export const AboutSettingsScreen: React.FC<AboutSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { runtimeName, lastInferenceLatencyMs } = useLLMHealthStore();
  const { activeBackend, backendName, lastTokensPerSecond } = useInferenceTelemetryStore();
  const [profile, setProfile] = useState<DeviceHardwareProfile>(() =>
    DeviceCapabilityService.getHardwareProfile()
  );
  const [hwInfo, setHwInfo] = useState<HardwareDetectionResult | null>(null);

  useEffect(() => {
    DeviceCapabilityService.fetchHardwareProfile().then(setProfile).catch(() => {});
    HardwareAccelerationDetector.detectCapabilities().then(setHwInfo).catch(() => {});
  }, []);

  const totalRamGb = profile.totalRamMb !== null ? (profile.totalRamMb / 1024).toFixed(1) : null;
  const freeRamGb = profile.availableRamMb !== null ? (profile.availableRamMb / 1024).toFixed(1) : null;
  const totalStorageGb = profile.storageTotalMb !== null ? Math.round(profile.storageTotalMb / 1024) : null;
  const freeStorageGb = profile.storageAvailableMb !== null ? Math.round(profile.storageAvailableMb / 1024) : null;
  const deviceDisplayName = profile.deviceModel
    ? `${profile.deviceBrand ? `${profile.deviceBrand.toUpperCase()} ` : ''}${profile.deviceModel}`
    : '-';
  const hasNpu = hwInfo?.availableBackends.some((b) => b.type === 'NPU' && b.isAvailable);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="About"
        subtitle="App information and device hardware specifications"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <SettingsSection title="About this app">
          <SettingsRow
            icon="info"
            title="Private AI Assistant"
            description="Speech recognition, offline language reasoning, and speech synthesis run 100% locally on this device without cloud servers."
            last
          />
        </SettingsSection>

        {/* ── Real System & Hardware Specifications ──────────────────── */}
        <SettingsSection title="System & hardware details">
          <SettingsRow
            icon="info"
            title="Device Model"
            description={profile.deviceBrand ? `Manufacturer: ${profile.deviceBrand}` : '-'}
            value={deviceDisplayName}
          />
          <SettingsRow
            icon="cpu"
            title="Processor / SoC"
            description={profile.cpuCores ? `${profile.cpuCores} Physical Cores · ${profile.cpuArchitecture}` : profile.cpuArchitecture !== '-' ? profile.cpuArchitecture : '-'}
            value={profile.socModel || '-'}
          />
          <SettingsRow
            icon="zap"
            title="GPU Accelerator"
            description={hwInfo?.gpuDeviceName ? 'OpenCL / Vulkan hardware acceleration' : '-'}
            value={hwInfo?.gpuDeviceName || '-'}
          />
          <SettingsRow
            icon="activity"
            title="NPU Subsystem"
            description={hasNpu ? 'Qualcomm Hexagon HTP / Android NNAPI' : '-'}
            value={hasNpu ? 'Detected' : '-'}
          />
          <SettingsRow
            icon="database"
            title="System RAM"
            description={freeRamGb !== null ? `${freeRamGb} GB free memory for model inference` : '-'}
            value={totalRamGb !== null ? `${totalRamGb} GB` : '-'}
          />
          <SettingsRow
            icon="hard-drive"
            title="Internal Storage"
            description={freeStorageGb !== null ? `${freeStorageGb} GB free space on private storage` : '-'}
            value={totalStorageGb !== null ? `${totalStorageGb} GB` : '-'}
          />
          <SettingsRow
            icon="shield"
            title="Operating System"
            description={Platform.OS === 'android' ? `API Level ${Platform.Version}` : '-'}
            value={profile.osVersion || '-'}
          />
          <SettingsRow
            icon="sparkles"
            title="Hardware Tier"
            description="Evaluated for on-device GGUF transformer offloading"
            value={profile.recommendedHardwareTier ? `${profile.recommendedHardwareTier} Tier` : '-'}
            last
          />
        </SettingsSection>

        {/* ── Hardware & Performance ──────────────────────────────────── */}
        <SettingsSection title="Hardware & Performance">
          <SettingsRow
            icon="zap"
            title="Active acceleration"
            description={backendName}
            value={activeBackend}
          />
          <SettingsRow
            icon="cpu"
            title="Processor & RAM"
            description={`${hwInfo?.deviceSocSummary || profile.cpuArchitecture || '-'} · ${
              profile.availableRamMb !== null ? `${Math.round(profile.availableRamMb / 1024)} GB free` : '-'
            }`}
            value="Compatible"
          />
          <SettingsRow
            icon="activity"
            title="Inference speed & latency"
            description={
              lastInferenceLatencyMs
                ? `Last reply in ${lastInferenceLatencyMs} ms`
                : 'Ready for requests'
            }
            value={lastTokensPerSecond ? `${lastTokensPerSecond} tok/s` : 'Ready'}
            last
          />
        </SettingsSection>

        <SettingsSection title="App details">
          <SettingsRow title="App Version" value="1.0.0 (Release)" />
          <SettingsRow title="Active Hardware Engine" value={activeBackend} />
          <SettingsRow title="Model Runtime" value={runtimeName || backendName} />
          <SettingsRow title="Network Privacy" value="100% Offline" last />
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
});
