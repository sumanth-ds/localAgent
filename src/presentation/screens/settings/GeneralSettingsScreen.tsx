import React from 'react';
import { View, Text, StyleSheet, Switch, TouchableOpacity, Alert, AppState, Platform } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { usePrivacyAuditStore } from '../../../state/usePrivacyAuditStore';
import { useMemoryStore } from '../../../state/useMemoryStore';
import { useTheme } from '../../../constants/DesignTokens';
import ExpoVoiceService from '../../../../modules/expo-voice-service/src';
import { SettingsRow, SettingsSection } from './SettingsList';

interface GeneralSettingsScreenProps {
  onBack: () => void;
}

export const GeneralSettingsScreen: React.FC<GeneralSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const {
    config,
    updateConfig,
    audioFeedbackEnabled,
    setAudioFeedback,
    setOnboarded,
  } = useSettingsStore();

  const { clearAll: clearMemories } = useMemoryStore();
  const { clearLogs } = usePrivacyAuditStore();
  const [isDefaultAssistant, setIsDefaultAssistant] = React.useState(false);

  React.useEffect(() => {
    const refresh = () => setIsDefaultAssistant(ExpoVoiceService?.isDefaultVoiceAssistant?.() || false);
    refresh();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    return () => subscription.remove();
  }, []);

  const chooseSystemAssistant = async () => {
    const opened = await ExpoVoiceService?.openVoiceAssistantSettings?.();
    if (!opened) Alert.alert('Assistant settings unavailable', 'This Android version does not expose voice assistant selection.');
  };

  const handleResetData = () => {
    Alert.alert(
      'Reset Local Data',
      'This will erase local conversation memory and privacy logs on this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            await clearMemories();
            clearLogs();
            Alert.alert('Reset Complete', 'Local memory and logs have been cleared.');
          },
        },
      ]
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="General"
        subtitle="App behavior, voice feedback & system policies"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Core System Policy */}
        <SettingsSection title="Assistant">
          <SettingsRow icon="shield" title="Keep processing on this device" description="Use the app’s local model and tools" right={<Switch value={config.zeroEgressStrict} onValueChange={(val) => updateConfig({ zeroEgressStrict: val })} thumbColor={config.zeroEgressStrict ? theme.accentPrimary : '#666'} trackColor={{ false: '#333', true: theme.activeTabBg }} />} />
          <SettingsRow icon="volume" title="Spoken replies" description="Read assistant responses aloud" right={<Switch value={audioFeedbackEnabled} onValueChange={setAudioFeedback} thumbColor={audioFeedbackEnabled ? theme.accentPrimary : '#666'} trackColor={{ false: '#333', true: theme.activeTabBg }} />} last />
        </SettingsSection>

        <SettingsSection title="Voice wake-up">
          <SettingsRow icon="mic" title="In-app phrase listening" description="One session while the Voice page is open. It stops after a match or timeout." right={<Switch value={config.wakeWordEnabled} onValueChange={(val) => updateConfig({ wakeWordEnabled: val })} thumbColor={config.wakeWordEnabled ? theme.accentPrimary : '#666'} trackColor={{ false: '#333', true: theme.activeTabBg }} />} footer={<Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>This is not a low-power detector and does not listen in the background or while locked.</Text>} />
          {Platform.OS === 'android' ? <SettingsRow icon="mic" title="Android system assistant" description={isDefaultAssistant ? 'Selected. Use Android’s supported assistant gesture or wake method.' : 'Set this app as the default assistant for Android-managed invocation.'} right={<TouchableOpacity onPress={chooseSystemAssistant} accessibilityRole="button"><Text style={[styles.actionText, { color: theme.accentPrimary }]}>{isDefaultAssistant ? 'Manage' : 'Set up'}</Text></TouchableOpacity>} footer={<Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>A custom “Hey Agent” phrase needs a wake-word model or device support.</Text>} last /> : null}
        </SettingsSection>

        <SettingsSection title="App setup">
          <SettingsRow icon="refresh" title="Run setup again" description="Review the device setup choices" onPress={() => setOnboarded(false)} />
          <SettingsRow icon="trash" title="Erase local memory and logs" description="Delete saved memories and privacy activity" danger onPress={handleResetData} last />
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
    marginBottom: 14,
  },
  row: {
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
    marginVertical: 14,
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
  assistantCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 16,
  },
  assistantButton: {
    borderRadius: 9,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  assistantButtonText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  actionText: { fontSize: 13, fontWeight: '700' },
  actionBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  dangerBtn: {
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  dangerBtnText: {
    color: '#EF4444',
    fontSize: 13,
    fontWeight: '700',
  },
  footerText: {
    textAlign: 'center',
    fontSize: 12,
    marginTop: 8,
  },
});
