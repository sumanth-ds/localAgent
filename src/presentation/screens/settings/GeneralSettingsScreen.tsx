import React from 'react';
import { View, Text, StyleSheet, Switch, TouchableOpacity, Alert, AppState, Platform } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore } from '../../../state/useSettingsStore';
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
  } = useSettingsStore();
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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="General"
        subtitle="Voice and app behavior"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Core System Policy */}
        <SettingsSection title="Assistant">
          <SettingsRow icon="volume" title="Read replies aloud" description="Speak the assistant’s responses" right={<Switch value={audioFeedbackEnabled} onValueChange={setAudioFeedback} thumbColor={audioFeedbackEnabled ? theme.accentPrimary : '#666'} trackColor={{ false: '#333', true: theme.activeTabBg }} />} last />
        </SettingsSection>

        <SettingsSection title="Voice wake-up">
          <SettingsRow icon="mic" title="Wake phrase: Hey Agent" description="On-device detection while enabled" right={<Switch value={config.wakeWordEnabled} onValueChange={(val) => updateConfig({ wakeWordEnabled: val })} thumbColor={config.wakeWordEnabled ? theme.accentPrimary : '#666'} trackColor={{ false: '#333', true: theme.activeTabBg }} />} footer={<Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>Stays armed for repeat wake-ups until turned off. Android shows a mic notification. Select Local Agent as your Android assistant for the system wake-up session.</Text>} />
          {Platform.OS === 'android' ? <SettingsRow icon="mic" title="Android assistant" description={isDefaultAssistant ? 'Selected · cross-app wake enabled' : 'Required for system-wide wake-up'} right={<TouchableOpacity onPress={chooseSystemAssistant} accessibilityRole="button"><Text style={[styles.actionText, { color: theme.accentPrimary }]}>{isDefaultAssistant ? 'Manage' : 'Choose'}</Text></TouchableOpacity>} footer={!isDefaultAssistant ? <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>Open Default apps → Digital assistant app → choose Local Agent. Lock-screen and background behavior still depend on Android and battery settings.</Text> : undefined} last /> : null}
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
