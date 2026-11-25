import React from 'react';
import { Text, StyleSheet, TouchableOpacity, Alert, AppState, Platform } from 'react-native';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme, SettingsTypography } from '../../../shared/theme';
import { AssistantRoleBridge } from '../../../engine/voice/AssistantRoleBridge';
import { AudioFeedbackManager } from '../../../engine/voice/AudioFeedbackManager';
import { SettingsRow, SettingsSection } from './SettingsList';
import { SettingsPageLayout, SettingsSwitch } from './components';

interface GeneralSettingsScreenProps {
  onBack: () => void;
  onOpenSpeechSettings?: () => void;
}

export const GeneralSettingsScreen: React.FC<GeneralSettingsScreenProps> = ({
  onBack,
  onOpenSpeechSettings,
}) => {
  const theme = useTheme();
  const {
    silentMicrophoneMode,
    micStartSoundEnabled,
    micStopSoundEnabled,
    recordingNotificationSoundEnabled,
    audioFeedbackEnabled,
    generalNotificationSoundEnabled,
    setSilentMicrophoneMode,
    setMicStartSoundEnabled,
    setMicStopSoundEnabled,
    setRecordingNotificationSoundEnabled,
    setAudioFeedback,
    setGeneralNotificationSoundEnabled,
  } = useSettingsStore();
  const [isDefaultAssistant, setIsDefaultAssistant] = React.useState(false);

  const syncPolicy = () => {
    void AudioFeedbackManager.getInstance().syncNativePolicy();
  };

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
          setIsDefaultAssistant(false);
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
      await roleBridge.openAssistantSettings();
      return;
    }

    const requested = await roleBridge.requestAssistantRole();
    if (!requested) {
      const opened = await roleBridge.openAssistantSettings();
      if (!opened) {
        Alert.alert(
          'Assistant settings unavailable',
          'This Android version does not expose voice assistant selection.'
        );
      }
    }
  };

  return (
    <SettingsPageLayout
      title="Voice"
      subtitle="Assistant speech and voice settings"
      onBack={onBack}
    >
      <SettingsSection title="Microphone & Sound Settings">
        <SettingsRow
          icon="mic"
          title="Silent microphone mode"
          description="Operate microphone without start/stop sounds"
          right={
            <SettingsSwitch
              value={silentMicrophoneMode}
              onValueChange={(val) => {
                setSilentMicrophoneMode(val);
                syncPolicy();
              }}
            />
          }
        />
        <SettingsRow
          icon="volume"
          title="Microphone start sound"
          description={
            silentMicrophoneMode
              ? 'Suppressed while Silent microphone mode is ON'
              : 'Play sound when microphone activates'
          }
          right={
            <SettingsSwitch
              value={micStartSoundEnabled}
              disabled={silentMicrophoneMode}
              onValueChange={(val) => {
                setMicStartSoundEnabled(val);
                syncPolicy();
              }}
            />
          }
        />
        <SettingsRow
          icon="volume"
          title="Microphone stop sound"
          description={
            silentMicrophoneMode
              ? 'Suppressed while Silent microphone mode is ON'
              : 'Play sound when microphone stops'
          }
          right={
            <SettingsSwitch
              value={micStopSoundEnabled}
              disabled={silentMicrophoneMode}
              onValueChange={(val) => {
                setMicStopSoundEnabled(val);
                syncPolicy();
              }}
            />
          }
        />
        <SettingsRow
          icon="bell"
          title="Recording notification sound"
          description={
            silentMicrophoneMode
              ? 'Suppressed while Silent microphone mode is ON'
              : 'Play recording status feedback'
          }
          right={
            <SettingsSwitch
              value={recordingNotificationSoundEnabled}
              disabled={silentMicrophoneMode}
              onValueChange={setRecordingNotificationSoundEnabled}
            />
          }
        />
        <SettingsRow
          icon="volume"
          title="Voice response sound"
          description="Play assistant voice responses"
          right={<SettingsSwitch value={audioFeedbackEnabled} onValueChange={setAudioFeedback} />}
        />
        <SettingsRow
          icon="bell"
          title="General notification sound"
          description="Play application notification sounds"
          right={
            <SettingsSwitch
              value={generalNotificationSoundEnabled}
              onValueChange={setGeneralNotificationSoundEnabled}
            />
          }
          last
        />
      </SettingsSection>

      <SettingsSection title="Voice & Assistant">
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
              <TouchableOpacity
                onPress={chooseSystemAssistant}
                accessibilityRole="button"
                accessibilityLabel={isDefaultAssistant ? 'Default digital assistant selected' : 'Set as default digital assistant'}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text
                  style={[
                    styles.actionText,
                    { color: isDefaultAssistant ? theme.accentSecondary : theme.accentPrimary },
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
                <Text style={[styles.rowSubtitle, { color: theme.accentSecondary }]}>
                  Active as system assistant. Can be launched from lock screen and system assistant triggers.
                </Text>
              )
            }
            last
          />
        ) : null}
      </SettingsSection>
    </SettingsPageLayout>
  );
};

const styles = StyleSheet.create({
  actionText: {
    ...SettingsTypography.actionText,
  },
  rowSubtitle: {
    ...SettingsTypography.rowSubtitle,
    marginTop: 6,
  },
});
