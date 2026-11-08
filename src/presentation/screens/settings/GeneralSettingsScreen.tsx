import React from 'react';
import { View, Text, StyleSheet, Switch, TouchableOpacity, Alert, AppState, Platform } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme, SettingsTypography } from '../../../constants/DesignTokens';
import ExpoVoiceService from '../../../../modules/expo-voice-service/src';
import { AssistantRoleBridge } from '../../../engine/voice/AssistantRoleBridge';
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
    let isMounted = true;
    const refresh = async () => {
      try {
        const roleBridge = AssistantRoleBridge.getInstance();
        const status = await roleBridge.getRoleStatus();
        if (isMounted) {
          setIsDefaultAssistant(status.isHeld);
        }
      } catch {
        if (isMounted) {
          setIsDefaultAssistant(ExpoVoiceService?.isDefaultVoiceAssistant?.() || false);
        }
      }
    };

    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refresh();
      }
    });
    return () => {
      isMounted = false;
      subscription.remove();
    };
  }, []);

  const chooseSystemAssistant = async () => {
    const roleBridge = AssistantRoleBridge.getInstance();
    if (isDefaultAssistant) {
      const opened = await roleBridge.openAssistantSettings();
      if (!opened) {
        ExpoVoiceService?.openVoiceAssistantSettings?.();
      }
      return;
    }

    const requested = await roleBridge.requestAssistantRole();
    if (!requested) {
      const opened = await roleBridge.openAssistantSettings();
      if (!opened && !ExpoVoiceService?.openVoiceAssistantSettings?.()) {
        Alert.alert(
          'Assistant settings unavailable',
          'This Android version does not expose voice assistant selection.'
        );
      }
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Voice"
        subtitle="Assistant speech and voice settings"
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Speech & Assistant Settings Grouped */}
        <SettingsSection>
          <SettingsRow
            icon="volume"
            title="Read replies aloud"
            right={
              <Switch
                value={audioFeedbackEnabled}
                onValueChange={setAudioFeedback}
                thumbColor={audioFeedbackEnabled ? theme.accentPrimary : '#666'}
                trackColor={{ false: '#333', true: theme.activeTabBg }}
              />
            }
            last={!onOpenSpeechSettings && Platform.OS !== 'android'}
          />
          {onOpenSpeechSettings ? (
            <SettingsRow
              icon="sliders"
              title="Speech Recognition"
              onPress={onOpenSpeechSettings}
              last={Platform.OS !== 'android'}
            />
          ) : null}
          {Platform.OS === 'android' ? (
            <SettingsRow
              icon="mic"
              title="Default digital assistant"
              right={
                <TouchableOpacity onPress={chooseSystemAssistant} accessibilityRole="button">
                  <Text
                    style={[
                      styles.actionText,
                      { color: isDefaultAssistant ? '#10B981' : theme.accentPrimary },
                    ]}
                  >
                    {isDefaultAssistant ? 'Selected' : 'Set Default'}
                  </Text>
                </TouchableOpacity>
              }
              footer={
                !isDefaultAssistant ? (
                  <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
                    Set as system assistant to enable power button, home button, and lock screen voice invocation.
                  </Text>
                ) : (
                  <Text style={[styles.rowSubtitle, { color: '#10B981' }]}>
                    Active as system assistant. Can be launched from lock screen and system assistant triggers.
                  </Text>
                )
              }
              last
            />
          ) : null}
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
  actionText: {
    ...SettingsTypography.actionText,
  },
  rowSubtitle: {
    ...SettingsTypography.rowSubtitle,
    marginTop: 6,
  },
});
