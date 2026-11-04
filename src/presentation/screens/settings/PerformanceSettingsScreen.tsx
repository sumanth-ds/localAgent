import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsRow, SettingsSection } from './SettingsList';
import { AppIcon } from '../../components/AppIcon';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';
import { DeviceCapabilityService } from '../../../engine/ai/DeviceCapabilityService';
import type { RuntimeExecutionConditions } from '../../../engine/ai/RuntimeWorkloadPolicy';
import {
  HardwareAccelerationDetector,
  type HardwareDetectionResult,
} from '../../../engine/ai/HardwareAccelerationDetector';
import { BackendDownloadManager, type BackendType } from '../../../engine/ai/BackendDownloadManager';
import { RuntimeFactory } from '../../../engine/ai/RuntimeFactory';

interface PerformanceSettingsScreenProps {
  onBack: () => void;
  onOpenHardwareBackends?: () => void;
}

export const PerformanceSettingsScreen: React.FC<PerformanceSettingsScreenProps> = ({
  onBack,
  onOpenHardwareBackends,
}) => {
  const theme = useTheme();
  const [runtimeConditions, setRuntimeConditions] = useState<RuntimeExecutionConditions | null>(null);
  const [hwInfo, setHwInfo] = useState<HardwareDetectionResult | null>(null);
  const [installedBackends, setInstalledBackends] = useState<BackendType[]>(['CPU']);
  const {
    agentTurnP50Ms,
    agentTurnP95Ms,
    agentTurnCount,
    userPreference,
    setUserPreference,
    activeBackend,
    backendName,
  } = useInferenceTelemetryStore();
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
    };
    refreshConditions();
    const refreshTimer = setInterval(refreshConditions, 30_000);

    HardwareAccelerationDetector.detectCapabilities()
      .then((info) => {
        if (active) setHwInfo(info);
      })
      .catch(() => {});

    BackendDownloadManager.getInstalledBackends()
      .then((installed) => {
        if (active) setInstalledBackends(installed);
      })
      .catch(() => {});

    return () => {
      active = false;
      clearInterval(refreshTimer);
    };
  }, []);

  const hasGpu = hwInfo?.availableBackends?.some((b) => b.type === 'GPU' && b.isAvailable) ?? false;
  const hasNpu = hwInfo?.availableBackends?.some((b) => b.type === 'NPU' && b.isAvailable) ?? false;

  const compatibleModesText = [
    'CPU (NEON)',
    hasGpu ? 'GPU (OpenCL)' : null,
    hasNpu ? 'NPU (Hexagon)' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Performance"
        subtitle="Balance reply speed and battery use"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Hardware, Battery, and Latency Metrics Grouped */}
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
              <View style={[styles.segmentedContainer, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}>
                {([
                  { key: 'LOW', label: 'Saver' },
                  { key: 'MID', label: 'Balanced' },
                  { key: 'HIGH', label: 'Fast' },
                ] as const).map((item) => {
                  const isSelected = hardwareTier === item.key;
                  return (
                    <TouchableOpacity
                      key={item.key}
                      onPress={() => setHardwareTier(item.key)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      style={[
                        styles.segmentedButton,
                        isSelected && [
                          styles.segmentedButtonActive,
                          { backgroundColor: theme.accentPrimary },
                        ],
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentedButtonText,
                          { color: isSelected ? theme.primaryActionText : theme.textSecondary },
                          isSelected && { fontWeight: '700' },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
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
              <Switch
                value={batterySaverThrottling}
                onValueChange={setBatterySaverThrottling}
                thumbColor={batterySaverThrottling ? theme.accentPrimary : '#666'}
                trackColor={{ false: '#333', true: theme.activeTabBg }}
              />
            }
          />
          <SettingsRow
            icon="clock"
            title="Request latency p50"
            value={agentTurnP50Ms === null ? 'Not measured' : `${agentTurnP50Ms} ms`}
          />
          <SettingsRow
            icon="clock"
            title="Request latency p95"
            value={agentTurnP95Ms === null ? 'Not measured' : `${agentTurnP95Ms} ms`}
            last
          />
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
  inlineChoices: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  choiceText: {
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  segmentedContainer: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    padding: 3,
    gap: 4,
  },
  segmentedButton: {
    flex: 1,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  segmentedButtonActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentedButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
