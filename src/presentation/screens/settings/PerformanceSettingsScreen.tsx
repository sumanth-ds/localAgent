import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme, SettingsTypography } from '../../../constants/DesignTokens';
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
  const [nativeStatus, setNativeStatus] = useState<RuntimeStatus | null>(null);
  const [nativePercentiles, setNativePercentiles] = useState<PerformancePercentiles | null>(null);
  const {
    agentTurnP50Ms,
    agentTurnP95Ms,
    userPreference,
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

      void RuntimeStatusBridge.getInstance()
        .getRuntimeStatus()
        .then((status) => {
          if (active) setNativeStatus(status);
        })
        .catch(() => {});

      void RuntimeStatusBridge.getInstance()
        .getPerformancePercentiles()
        .then((p) => {
          if (active) setNativePercentiles(p);
        })
        .catch(() => {});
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
    ...SettingsTypography.actionText,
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
    ...SettingsTypography.segmentedText,
  },
});
