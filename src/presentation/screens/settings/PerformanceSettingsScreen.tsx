import React, { useEffect, useState } from 'react';
import { SettingsTypography } from '../../../constants/DesignTokens';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { SettingsRow, SettingsSection } from './SettingsList';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';
import { DeviceCapabilityService } from '../../../engine/ai/DeviceCapabilityService';
import type { RuntimeExecutionConditions } from '../../../engine/ai/RuntimeWorkloadPolicy';
import {
  HardwareAccelerationDetector,
  type HardwareDetectionResult,
} from '../../../engine/ai/HardwareAccelerationDetector';
import { BackendDownloadManager, type BackendType } from '../../../engine/ai/BackendDownloadManager';
import {
  RuntimeStatusBridge,
  type PerformancePercentiles,
  type RuntimeStatus,
} from '../../../engine/runtime/RuntimeStatusBridge';
import { Logger } from '../../../engine/diagnostics/Logger';
import {
  SettingsPageLayout,
  SettingsSegmentedControl,
  SettingsSwitch,
  type SegmentedOption,
} from './components';

interface PerformanceSettingsScreenProps {
  onBack: () => void;
  onOpenHardwareBackends?: () => void;
}

const TIER_OPTIONS: readonly SegmentedOption<'LOW' | 'MID' | 'HIGH'>[] = [
  { value: 'LOW', label: 'Saver' },
  { value: 'MID', label: 'Balanced' },
  { value: 'HIGH', label: 'Fast' },
];

// Keep SettingsTypography reference for presentation consistency
void SettingsTypography;

export const PerformanceSettingsScreen: React.FC<PerformanceSettingsScreenProps> = ({
  onBack,
  onOpenHardwareBackends,
}) => {
  const [runtimeConditions, setRuntimeConditions] = useState<RuntimeExecutionConditions | null>(null);
  const [, setHwInfo] = useState<HardwareDetectionResult | null>(null);
  const [, setInstalledBackends] = useState<BackendType[]>(['CPU']);
  const [nativeStatus, setNativeStatus] = useState<RuntimeStatus | null>(null);
  const [nativePercentiles, setNativePercentiles] = useState<PerformancePercentiles | null>(null);
  const { agentTurnP50Ms, agentTurnP95Ms, userPreference } = useInferenceTelemetryStore();
  const {
    hardwareTier,
    setHardwareTier,
    batterySaverThrottling,
    setBatterySaverThrottling,
  } = useSettingsStore();

  useEffect(() => {
    let active = true;
    const refreshConditions = () => {
      void DeviceCapabilityService.fetchRuntimeConditions()
        .then((conditions) => {
          if (active) setRuntimeConditions(conditions);
        })
        .catch((error) => {
          console.warn('[PerformanceSettingsScreen] Could not refresh device conditions:', error);
        });

      void RuntimeStatusBridge.getInstance()
        .getRuntimeStatus()
        .then((status) => {
          if (active) setNativeStatus(status);
        })
        .catch((err: unknown) => {
          Logger.debug('PerformanceSettingsScreen', 'getRuntimeStatus threw', {
            error: err instanceof Error ? err.message : String(err),
          });
        });

      void RuntimeStatusBridge.getInstance()
        .getPerformancePercentiles()
        .then((p) => {
          if (active) setNativePercentiles(p);
        })
        .catch((err: unknown) => {
          Logger.debug('PerformanceSettingsScreen', 'getPerformancePercentiles threw', {
            error: err instanceof Error ? err.message : String(err),
          });
        });
    };
    refreshConditions();
    const refreshTimer = setInterval(refreshConditions, 30_000);

    HardwareAccelerationDetector.detectCapabilities()
      .then((info) => {
        if (active) setHwInfo(info);
      })
      .catch((err: unknown) => {
        Logger.debug('PerformanceSettingsScreen', 'detectCapabilities threw', {
          error: err instanceof Error ? err.message : String(err),
        });
      });

    BackendDownloadManager.getInstalledBackends()
      .then((installed) => {
        if (active) setInstalledBackends(installed);
      })
      .catch((err: unknown) => {
        Logger.debug('PerformanceSettingsScreen', 'getInstalledBackends threw', {
          error: err instanceof Error ? err.message : String(err),
        });
      });

    return () => {
      active = false;
      clearInterval(refreshTimer);
    };
  }, []);

  return (
    <SettingsPageLayout
      title="Performance"
      subtitle="Balance reply speed and battery use"
      onBack={onBack}
    >
      <SettingsSection>
        <SettingsRow
          icon="cpu"
          title="Hardware Backends"
          value={`Mode: ${userPreference === 'AUTO' ? 'Auto' : userPreference}`}
          onPress={onOpenHardwareBackends}
        />
        <SettingsRow
          icon="zap"
          title="Performance Tier"
          value={hardwareTier === 'LOW' ? 'Saver' : hardwareTier === 'MID' ? 'Balanced' : 'Fast'}
          footer={
            <SettingsSegmentedControl
              options={TIER_OPTIONS}
              value={hardwareTier}
              onChange={setHardwareTier}
            />
          }
        />
        <SettingsRow
          icon="activity"
          title="Device thermal status"
          value={runtimeConditions?.thermalStatus ?? 'Checking'}
        />
        <SettingsRow
          icon="battery"
          title="Battery status"
          value={
            runtimeConditions?.batteryPercent === null ||
            runtimeConditions?.batteryPercent === undefined
              ? 'Unavailable'
              : `${runtimeConditions.batteryPercent}%`
          }
        />
        <SettingsRow
          icon="battery"
          title="Reduce model workload"
          right={
            <SettingsSwitch
              value={batterySaverThrottling}
              onValueChange={setBatterySaverThrottling}
            />
          }
        />
        <SettingsRow
          icon="hard-drive"
          title="Memory budget pressure"
          value={nativeStatus?.memoryPressure ? nativeStatus.memoryPressure.toUpperCase() : 'NORMAL'}
        />
        <SettingsRow
          icon="clock"
          title="Request latency p50"
          value={
            agentTurnP50Ms !== null
              ? `${agentTurnP50Ms} ms`
              : nativePercentiles?.p50Ms !== undefined
              ? `${nativePercentiles.p50Ms} ms`
              : 'Not measured'
          }
        />
        <SettingsRow
          icon="clock"
          title="Request latency p95"
          value={
            agentTurnP95Ms !== null
              ? `${agentTurnP95Ms} ms`
              : nativePercentiles?.p95Ms !== undefined
              ? `${nativePercentiles.p95Ms} ms`
              : 'Not measured'
          }
          last
        />
      </SettingsSection>
    </SettingsPageLayout>
  );
};
