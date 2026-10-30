import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useTheme } from '../../../constants/DesignTokens';

interface PerformanceSettingsScreenProps {
  onBack: () => void;
}

export const PerformanceSettingsScreen: React.FC<PerformanceSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const {
    hardwareTier,
    setHardwareTier,
    cpuThreads,
    setCpuThreads,
    batterySaverThrottling,
    setBatterySaverThrottling,
  } = useSettingsStore();

  const { profile } = useLLMHealthStore();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Performance"
        subtitle="Hardware tier, thread allocation & throttling"
        onBack={onBack}
        actionBadge={`TIER: ${hardwareTier}`}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Hardware Qualification Tier */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>
            HARDWARE QUALIFICATION TIER
          </Text>
          <Text style={[styles.cardExplainer, { color: theme.textSecondary }]}>
            Determines context window limits, concurrency, and model quantization profiles.
          </Text>

          <View style={styles.tierRow}>
            {(['LOW', 'MID', 'HIGH'] as const).map((tier) => {
              const isSelected = hardwareTier === tier;
              return (
                <TouchableOpacity
                  key={tier}
                  style={[
                    styles.tierBtn,
                    {
                      backgroundColor: isSelected ? theme.activeTabBg : theme.surfaceElevated,
                      borderColor: isSelected ? theme.accentPrimary : theme.border,
                    },
                  ]}
                  onPress={() => setHardwareTier(tier)}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.tierTitle,
                      { color: isSelected ? theme.accentPrimary : theme.textPrimary },
                    ]}
                  >
                    {tier}
                  </Text>
                  <Text style={[styles.tierSub, { color: theme.textMuted }]}>
                    {tier === 'LOW' ? '< 3GB RAM' : tier === 'MID' ? '4-6GB RAM' : '8GB+ RAM'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* CPU Core Allocation */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>
            INFERENCE THREADS ALLOCATION
          </Text>
          <Text style={[styles.cardExplainer, { color: theme.textSecondary }]}>
            Number of ARM performance cores allocated to llama.cpp C++ inference engine.
          </Text>

          <View style={styles.threadSelector}>
            {[1, 2, 4, 6, 8].map((count) => {
              const isSelected = cpuThreads === count;
              return (
                <TouchableOpacity
                  key={count}
                  style={[
                    styles.threadCircle,
                    {
                      backgroundColor: isSelected ? theme.accentPrimary : theme.surfaceElevated,
                      borderColor: isSelected ? theme.accentPrimary : theme.border,
                    },
                  ]}
                  onPress={() => setCpuThreads(count)}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.threadText,
                      { color: isSelected ? '#FFF' : theme.textPrimary },
                    ]}
                  >
                    {count}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={[styles.threadFootnote, { color: theme.textMuted }]}>
            Allocated: {cpuThreads} ARM Cores • SIMD Vectorization: {profile.hardwareAcceleration}
          </Text>
        </View>

        {/* Thermal & Battery Throttling */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>
            BATTERY & THERMAL GUARDS
          </Text>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: theme.textPrimary }]}>
                Battery-Aware Throttling
              </Text>
              <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
                Drop to 2 inference threads and reduce context when battery is below 20%
              </Text>
            </View>
            <Switch
              value={batterySaverThrottling}
              onValueChange={setBatterySaverThrottling}
              thumbColor={batterySaverThrottling ? theme.accentPrimary : '#666'}
              trackColor={{ false: '#333', true: theme.activeTabBg }}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: theme.textSecondary }]}>OOM Crash Prevention</Text>
            <Text style={[styles.infoValue, { color: theme.accentSecondary }]}>
              Active (500 MB Buffer Guard)
            </Text>
          </View>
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
