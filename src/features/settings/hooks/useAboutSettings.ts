import { useState, useEffect, useCallback } from 'react';
import { Platform } from 'react-native';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';
import { useModelStore } from '../../../state/useModelStore';
import { InferenceBenchmarkEngine } from '../../../engine/ai/InferenceBenchmarkEngine';
import { ModelDownloader } from '../../../engine/ai/ModelDownloader';
import {
  DeviceCapabilityService,
  type DeviceHardwareProfile,
} from '../../../engine/ai/DeviceCapabilityService';
import {
  HardwareAccelerationDetector,
  type HardwareDetectionResult,
} from '../../../engine/ai/HardwareAccelerationDetector';
import { Logger } from '../../../engine/diagnostics/Logger';
import { getGpuAvailabilityStatus } from '../../../engine/ai/GpuAvailabilityStatus';

export function useAboutSettings() {
  const { runtimeName } = useLLMHealthStore();
  const { activeBackend, backendName, lastTokensPerSecond, benchmarks, isBenchmarking } =
    useInferenceTelemetryStore();
  const { activeModelId } = useModelStore();

  const [profile, setProfile] = useState<DeviceHardwareProfile>(() =>
    DeviceCapabilityService.getHardwareProfile()
  );
  const [hwInfo, setHwInfo] = useState<HardwareDetectionResult | null>(null);
  const [benchmarkError, setBenchmarkError] = useState<string | null>(null);

  const runBenchmark = useCallback(async () => {
    setBenchmarkError(null);
    try {
      const modelDownloader = new ModelDownloader();
      const modelPath = await modelDownloader.resolveInstalledModelPath(activeModelId);
      if (!modelPath) {
        throw new Error('Download a local model before running a benchmark.');
      }
      await InferenceBenchmarkEngine.runFullBenchmark(modelPath);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setBenchmarkError(message);
      console.warn('[useAboutSettings] Backend benchmark failed:', error);
    }
  }, [activeModelId]);

  useEffect(() => {
    DeviceCapabilityService.fetchHardwareProfile()
      .then(setProfile)
      .catch((err: unknown) => {
        Logger.debug('useAboutSettings', 'fetchHardwareProfile failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    HardwareAccelerationDetector.detectCapabilities()
      .then(setHwInfo)
      .catch((err: unknown) => {
        Logger.debug('useAboutSettings', 'detectCapabilities failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }, []);

  const totalRamGb = profile.totalRamMb !== null ? (profile.totalRamMb / 1024).toFixed(1) : null;
  const totalStorageGb = profile.storageTotalMb !== null ? Math.round(profile.storageTotalMb / 1024) : null;

  const hasGpuBackend = hwInfo?.availableBackends?.some((b) => b.type === 'GPU' && b.isAvailable) ?? false;
  const gpuStatus = getGpuAvailabilityStatus(hwInfo?.physicalGpuName, hasGpuBackend || Boolean(hwInfo?.gpuDeviceName));

  const deviceDisplayName = profile.deviceModel
    ? `${profile.deviceBrand ? `${profile.deviceBrand.toUpperCase()} ` : ''}${profile.deviceModel}`
    : '-';
  const hasNpu = hwInfo?.availableBackends.some((b) => b.type === 'NPU' && b.isAvailable);

  const osDisplayName = profile.osVersion
    ? Platform.OS === 'android'
      ? `Android ${profile.osVersion}`
      : profile.osVersion
    : '-';

  return {
    profile,
    hwInfo,
    runtimeName,
    activeBackend,
    backendName,
    lastTokensPerSecond,
    benchmarks,
    isBenchmarking,
    benchmarkError,
    runBenchmark,
    totalRamGb,
    totalStorageGb,
    hasGpuBackend,
    gpuStatus,
    deviceDisplayName,
    hasNpu,
    osDisplayName,
  };
}
