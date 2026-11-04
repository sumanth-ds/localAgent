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
  onOpenSpeechSettings?: () => void;
}

export const GeneralSettingsScreen: React.FC<GeneralSettingsScreenProps> = ({ onBack, onOpenSpeechSettings }) => {
  const theme = useTheme();
  const {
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
        title="Voice"
        subtitle="Assistant speech and voice settings"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Assistant Spoken Feedback */}
        <SettingsSection title="Speech Feedback">
          <SettingsRow
            icon="volume"
            title="Read replies aloud"
            description="Speak assistant answers automatically via on-device text-to-speech"
            right={
              <Switch
                value={audioFeedbackEnabled}
                onValueChange={setAudioFeedback}
                thumbColor={audioFeedbackEnabled ? theme.accentPrimary : '#666'}
                trackColor={{ false: '#333', true: theme.activeTabBg }}
              />
            }
            last={!onOpenSpeechSettings}
          />
          {onOpenSpeechSettings ? (
            <SettingsRow
              icon="sliders"
              title="Speech Recognition"
              description="Configure input engine (Android / Local Sherpa), language & offline models"
              onPress={onOpenSpeechSettings}
              last
            />
          ) : null}
        </SettingsSection>

        {/* System Assistant Integration */}
        {Platform.OS === 'android' ? (
          <SettingsSection title="System Assistant Integration">
            <SettingsRow
              icon="mic"
              title="Default digital assistant"
              description={isDefaultAssistant ? 'Selected · cross-app wake active' : 'Set as default assistant for system-wide wake'}
              right={
                <TouchableOpacity onPress={chooseSystemAssistant} accessibilityRole="button">
                  <Text style={[styles.actionText, { color: theme.accentPrimary }]}>
                    {isDefaultAssistant ? 'Manage' : 'Set Default'}
                  </Text>
                </TouchableOpacity>
              }
              footer={
                !isDefaultAssistant ? (
                  <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
                    Open Default apps → Digital assistant app → choose K Voice. Required for hands-free wake-up and lock screen invocation.
                  </Text>
                ) : undefined
              }
              last
            />
          </SettingsSection>
        ) : null}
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
  actionText: {
    fontSize: 14,
    fontWeight: '700',
  },
  rowSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 6,
  },
});
