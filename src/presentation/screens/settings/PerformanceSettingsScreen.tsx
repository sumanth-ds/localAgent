import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsRow, SettingsSection } from './SettingsList';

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
      />

      <ScrollView contentContainerStyle={styles.content}>
        <SettingsSection title="Device performance">
          <SettingsRow icon="cpu" title="Device class" description="Choose how much memory and processing power to use" right={<View style={styles.inlineChoices}>{(['LOW', 'MID', 'HIGH'] as const).map((tier) => <TouchableOpacity key={tier} onPress={() => setHardwareTier(tier)} accessibilityRole="button" accessibilityState={{ selected: hardwareTier === tier }}><Text style={[styles.choiceText, { color: hardwareTier === tier ? theme.accentPrimary : theme.textSecondary }]}>{tier}</Text></TouchableOpacity>)}</View>} />
          <SettingsRow icon="zap" title="Inference threads" description={`${cpuThreads} threads · ${profile.hardwareAcceleration}`} right={<View style={styles.inlineChoices}>{[1, 2, 4, 6, 8].map((count) => <TouchableOpacity key={count} onPress={() => setCpuThreads(count)} accessibilityRole="button" accessibilityState={{ selected: cpuThreads === count }}><Text style={[styles.choiceText, { color: cpuThreads === count ? theme.accentPrimary : theme.textSecondary }]}>{count}</Text></TouchableOpacity>)}</View>} last />
        </SettingsSection>
        <SettingsSection title="Battery">
          <SettingsRow icon="battery" title="Battery-aware performance" description="Reduce model load when battery is low" right={<Switch value={batterySaverThrottling} onValueChange={setBatterySaverThrottling} thumbColor={batterySaverThrottling ? theme.accentPrimary : '#666'} trackColor={{ false: '#333', true: theme.activeTabBg }} />} />
          <SettingsRow icon="shield" title="Memory protection" description="Helps avoid crashes when the device is low on memory" value="On" last />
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
