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
        {/* Hardware Acceleration & Backends */}
        <SettingsSection title="Hardware Acceleration">
          <SettingsRow
            icon="cpu"
            title="Hardware Backends"
            description={`Device compatible: ${compatibleModesText}`}
            value={`Mode: ${userPreference === 'AUTO' ? 'Auto' : userPreference}`}
            onPress={onOpenHardwareBackends}
            last
          />
        </SettingsSection>

        <SettingsSection title="Device performance">
          <View style={[styles.tierCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            <View style={styles.tierHeader}>
              <View style={[styles.tierIconBox, { backgroundColor: `${theme.accentPrimary}15` }]}>
                <AppIcon name="cpu" size={20} color={theme.accentPrimary} />
              </View>
              <View style={styles.tierHeaderInfo}>
                <Text style={[styles.tierTitle, { color: theme.textPrimary }]}>Performance Tier</Text>
                <Text style={[styles.tierSubtitle, { color: theme.textSecondary }]}>
                  {hardwareTier === 'LOW'
                    ? 'Battery Saver · Uses fewer threads to preserve power'
                    : hardwareTier === 'MID'
                    ? 'Balanced · Optimal balance of speed and battery'
                    : 'Maximum Speed · Allocates high-performance threads'}
                </Text>
              </View>
            </View>

            {/* Segmented Tier Selector */}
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
          </View>
        </SettingsSection>

        <SettingsSection title="Battery & Thermals">
          <SettingsRow
            icon="activity"
            title="Device thermal status"
            value={runtimeConditions?.thermalStatus ?? 'Checking'}
            description="Inference workload is reduced as the device heats up."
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
            description={
              runtimeConditions?.isCharging === true
                ? 'Charging'
                : runtimeConditions?.isPowerSaveMode === true
                  ? 'Battery saver is on'
                  : runtimeConditions?.isCharging === false
                    ? 'On battery'
                    : 'Power status unavailable'
            }
          />
          <SettingsRow
            icon="battery"
            title="Reduce model workload"
            description="Use fewer CPU threads and conservative generation sampling"
            right={
              <Switch
                value={batterySaverThrottling}
                onValueChange={setBatterySaverThrottling}
                thumbColor={batterySaverThrottling ? theme.accentPrimary : '#666'}
                trackColor={{ false: '#333', true: theme.activeTabBg }}
              />
            }
            last
          />
        </SettingsSection>

        <SettingsSection title="Measured response time">
          <SettingsRow
            icon="clock"
            title="Request latency p50"
            value={agentTurnP50Ms === null ? 'Not measured' : `${agentTurnP50Ms} ms`}
          />
          <SettingsRow
            icon="clock"
            title="Request latency p95"
            value={agentTurnP95Ms === null ? 'Not measured' : `${agentTurnP95Ms} ms`}
            description={`Based on the latest ${Math.min(agentTurnCount, 200)} assistant requests in this app session.`}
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
  tierCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 4,
  },
  tierHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  tierIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  tierHeaderInfo: {
    flex: 1,
  },
  tierTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  tierSubtitle: {
    fontSize: 12,
    lineHeight: 16,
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
