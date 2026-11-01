import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsRow, SettingsSection } from './SettingsList';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';
import { DeviceCapabilityService } from '../../../engine/ai/DeviceCapabilityService';
import type { RuntimeExecutionConditions } from '../../../engine/ai/RuntimeWorkloadPolicy';

interface PerformanceSettingsScreenProps {
  onBack: () => void;
}

export const PerformanceSettingsScreen: React.FC<PerformanceSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const [runtimeConditions, setRuntimeConditions] = useState<RuntimeExecutionConditions | null>(null);
  const { agentTurnP50Ms, agentTurnP95Ms, agentTurnCount } = useInferenceTelemetryStore();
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
        <SettingsSection title="Device performance">
          <SettingsRow icon="cpu" title="Performance" description="Higher uses more power for faster replies" right={<View style={styles.inlineChoices}>{(['LOW', 'MID', 'HIGH'] as const).map((tier) => <TouchableOpacity key={tier} onPress={() => setHardwareTier(tier)} accessibilityRole="button" accessibilityState={{ selected: hardwareTier === tier }}><Text style={[styles.choiceText, { color: hardwareTier === tier ? theme.accentPrimary : theme.textSecondary }]}>{tier === 'MID' ? 'Balanced' : tier === 'LOW' ? 'Saver' : 'Fast'}</Text></TouchableOpacity>)}</View>} last />
        </SettingsSection>
        <SettingsSection title="Battery">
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
          <SettingsRow icon="battery" title="Reduce model workload" description="Use fewer CPU threads and conservative generation sampling" right={<Switch value={batterySaverThrottling} onValueChange={setBatterySaverThrottling} thumbColor={batterySaverThrottling ? theme.accentPrimary : '#666'} trackColor={{ false: '#333', true: theme.activeTabBg }} />} last />
        </SettingsSection>
        <SettingsSection title="Measured response time">
          <SettingsRow icon="clock" title="Request latency p50" value={agentTurnP50Ms === null ? 'Not measured' : `${agentTurnP50Ms} ms`} />
          <SettingsRow icon="clock" title="Request latency p95" value={agentTurnP95Ms === null ? 'Not measured' : `${agentTurnP95Ms} ms`} description={`Based on the latest ${Math.min(agentTurnCount, 200)} assistant requests in this app session.`} last />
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
  inlineChoices: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  choiceText: { fontSize: 12, fontWeight: '700', paddingHorizontal: 2 },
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
    marginBottom: 8,
  },
  cardExplainer: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  tierRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tierBtn: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
  },
  tierTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  tierSub: {
    fontSize: 11,
    marginTop: 4,
  },
  threadSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: 8,
  },
  threadCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  threadText: {
    fontSize: 16,
    fontWeight: '800',
  },
  threadFootnote: {
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  rowSubtitle: {
    fontSize: 12,
    marginTop: 3,
    lineHeight: 16,
  },
  divider: {
    height: 1,
    marginVertical: 12,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoLabel: {
    fontSize: 13,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '700',
  },
});
