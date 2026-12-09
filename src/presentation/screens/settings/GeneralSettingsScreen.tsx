import React from 'react';
import { Text, StyleSheet, TouchableOpacity, Alert, AppState, Platform, PermissionsAndroid, Linking, NativeModules } from 'react-native';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme, SettingsTypography } from '../../../shared/theme';
import { AssistantRoleBridge } from '../../../engine/voice/AssistantRoleBridge';
import { AudioFeedbackManager } from '../../../engine/voice/AudioFeedbackManager';
import { VoiceCapabilityService } from '../../../services/VoiceCapabilityService';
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
    globalOrbEnabled,
    setGlobalOrbEnabled,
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
  const [overlayPermissionGranted, setOverlayPermissionGranted] = React.useState(false);
  const [recordAudioGranted, setRecordAudioGranted] = React.useState(false);
  const [distributionProfile, setDistributionProfile] = React.useState<'play' | 'direct'>('play');
  const [accessibilityRunning, setAccessibilityRunning] = React.useState(false);
  const [alwaysShowFloatingMic, setAlwaysShowFloatingMic] = React.useState(false);

  const syncPolicy = () => {
    void AudioFeedbackManager.getInstance().syncNativePolicy();
  };

  const refreshCapabilities = React.useCallback(async (isMountedCheck?: () => boolean) => {
    try {
      const roleBridge = AssistantRoleBridge.getInstance();
      const status = await roleBridge.getRoleStatus();
      if (!isMountedCheck || isMountedCheck()) {
        setIsDefaultAssistant(status.isHeld);
      }
    } catch {
      if (!isMountedCheck || isMountedCheck()) {
        setIsDefaultAssistant(false);
      }
    }

    if (Platform.OS === 'android') {
      try {
        const diag = await VoiceCapabilityService.getInstance().getDiagnostics();
        if (!isMountedCheck || isMountedCheck()) {
          setOverlayPermissionGranted(diag.overlayPermissionGranted);
          setRecordAudioGranted(diag.recordAudioGranted);
        }
      } catch {
        // Ignore diagnostics errors outside native runtime
      }

      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require('../../../../modules/expo-agent-tools/src');
        const agentTools = mod.default || mod;
        if (agentTools?.getDeviceAutomationStatus) {
          const parsed = JSON.parse(agentTools.getDeviceAutomationStatus()) as {
            distributionProfile?: string;
            accessibilityServiceRunning?: boolean;
          };
          if (!isMountedCheck || isMountedCheck()) {
            setDistributionProfile(parsed.distributionProfile === 'direct' ? 'direct' : 'play');
            setAccessibilityRunning(Boolean(parsed.accessibilityServiceRunning));
          }
        }
      } catch {
        // Ignore if native module unavailable
      }
      try {
        const dictationMod = NativeModules.DictationNativeModule as
          | { isAlwaysShowFloatingMic?: () => Promise<boolean> }
          | undefined;
        const alwaysShow = await dictationMod?.isAlwaysShowFloatingMic?.();
        if (typeof alwaysShow === 'boolean' && (!isMountedCheck || isMountedCheck())) {
          setAlwaysShowFloatingMic(alwaysShow);
        }
      } catch {
        // Ignore if native module unavailable
      }
    }
  }, []);

  React.useEffect(() => {
    let isMounted = true;
    void refreshCapabilities(() => isMounted);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshCapabilities(() => isMounted);
      }
    });
    return () => {
      isMounted = false;
      subscription.remove();
    };
  }, [refreshCapabilities]);

  const handleToggleGlobalOrb = async (enabled: boolean) => {
    const dictationMod = NativeModules.DictationNativeModule as
      | { setGlobalOrbEnabled?: (value: boolean) => Promise<boolean> }
      | undefined;

    if (!enabled) {
      setGlobalOrbEnabled(false);
      await dictationMod?.setGlobalOrbEnabled?.(false);
      return;
    }

    if (!overlayPermissionGranted) {
      Alert.alert(
        'Display Over Other Apps Required',
        'Kyvanta needs overlay permission to show the Global Assistant Orb across all apps.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Open Settings',
            onPress: () => {
              void VoiceCapabilityService.getInstance().requestOverlayPermission();
            },
          },
        ]
      );
      return;
    }

    setGlobalOrbEnabled(true);
    await dictationMod?.setGlobalOrbEnabled?.(true);
  };

  const handleToggleAlwaysShowFloatingMic = async (enabled: boolean) => {
    const dictationMod = NativeModules.DictationNativeModule as
      | { setAlwaysShowFloatingMic?: (value: boolean) => Promise<boolean> }
      | undefined;

    if (!enabled) {
      setAlwaysShowFloatingMic(false);
      await dictationMod?.setAlwaysShowFloatingMic?.(false);
      return;
    }

    if (!overlayPermissionGranted) {
      Alert.alert(
        'Display Over Other Apps Required',
        'Kyvanta needs overlay permission to keep the dictation mic bubble visible across apps.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Open Settings',
            onPress: () => {
              void VoiceCapabilityService.getInstance().requestOverlayPermission();
            },
          },
        ]
      );
      return;
    }

    setAlwaysShowFloatingMic(true);
    await dictationMod?.setAlwaysShowFloatingMic?.(true);
  };

  const handleRequestMicPermission = async () => {
    if (Platform.OS !== 'android') return;
    const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    if (res === PermissionsAndroid.RESULTS.GRANTED) {
      setRecordAudioGranted(true);
    } else if (res === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
      await Linking.openSettings();
    }
  };

  const handleOpenAccessibilitySettings = () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require('../../../../modules/expo-agent-tools/src');
      const agentTools = mod.default || mod;
      agentTools?.openAccessibilitySettings?.();
    } catch {
      void Linking.openSettings();
    }
  };

  const handleDisableForBankingApps = async () => {
    const dictationMod = NativeModules.DictationNativeModule as
      | { disableForBankingApps?: () => Promise<unknown> }
      | undefined;
    try {
      await dictationMod?.disableForBankingApps?.();
      setGlobalOrbEnabled(false);
      await refreshCapabilities(() => true);
      Alert.alert(
        'UPI / Banking Mode Enabled',
        'Kyvanta Accessibility services and floating overlays have been disabled so UPI Lite and banking apps work without warnings. You can re-enable Accessibility in Android Settings anytime.'
      );
    } catch {
      Alert.alert('Unable to Update', 'Please disable Accessibility manually in Android Settings.');
    }
  };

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
      {Platform.OS === 'android' ? (
        <SettingsSection title="Global Floating Agent">
          <SettingsRow
            icon="mic"
            title="Global Assistant Orb"
            description="Show or hide the floating AI assistant orb across all apps"
            right={
              <SettingsSwitch
                value={globalOrbEnabled}
                onValueChange={(val) => {
                  void handleToggleGlobalOrb(val);
                }}
              />
            }
          />
          <SettingsRow
            icon="mic"
            title="Always show floating mic"
            description="Keep the dictation mic visible without Accessibility (copies to clipboard for 1-tap paste)"
            right={
              <SettingsSwitch
                value={alwaysShowFloatingMic}
                onValueChange={(val) => {
                  void handleToggleAlwaysShowFloatingMic(val);
                }}
              />
            }
          />
          <SettingsRow
            icon="shield"
            title="Display over other apps"
            description="Required to show the Global Assistant Orb"
            right={
              <TouchableOpacity
                onPress={() => {
                  void VoiceCapabilityService.getInstance().requestOverlayPermission();
                }}
                accessibilityRole="button"
                accessibilityLabel={
                  overlayPermissionGranted
                    ? 'Display over other apps enabled'
                    : 'Grant display over other apps permission'
                }
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text
                  style={[
                    styles.actionText,
                    { color: overlayPermissionGranted ? theme.accentSecondary : theme.accentPrimary },
                  ]}
                >
                  {overlayPermissionGranted ? 'Enabled' : 'Grant Access'}
                </Text>
              </TouchableOpacity>
            }
          />
          <SettingsRow
            icon="settings"
            title="Open setup wizard"
            description="Review permissions, accessibility, battery, and offline speech model"
            onPress={() => {
              useSettingsStore.getState().setSetupStep(3);
              useSettingsStore.getState().setOnboarded(false);
            }}
          />
          <SettingsRow
            icon="mic"
            title="Microphone permission"
            description="Used only when you tap to speak"
            right={
              <TouchableOpacity
                onPress={() => {
                  void handleRequestMicPermission();
                }}
                accessibilityRole="button"
                accessibilityLabel={
                  recordAudioGranted ? 'Microphone permission granted' : 'Grant microphone permission'
                }
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text
                  style={[
                    styles.actionText,
                    { color: recordAudioGranted ? theme.accentSecondary : theme.accentPrimary },
                  ]}
                >
                  {recordAudioGranted ? 'Granted' : 'Grant Access'}
                </Text>
              </TouchableOpacity>
            }
            last={distributionProfile !== 'direct'}
          />
          {distributionProfile === 'direct' ? (
            <SettingsRow
              icon="zap"
              title="UI Automation (Direct)"
              description="Optional Accessibility service for Direct APK builds"
              right={
                <TouchableOpacity
                  onPress={handleOpenAccessibilitySettings}
                  accessibilityRole="button"
                  accessibilityLabel={
                    accessibilityRunning ? 'Accessibility automation enabled' : 'Enable accessibility automation'
                  }
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text
                    style={[
                      styles.actionText,
                      { color: accessibilityRunning ? theme.accentSecondary : theme.accentPrimary },
                    ]}
                  >
                    {accessibilityRunning ? 'Enabled' : 'Enable'}
                  </Text>
                </TouchableOpacity>
              }
            />
          ) : null}
          <SettingsRow
            icon="shield"
            title="Pause for UPI / Banking"
            description="Disable Accessibility & overlays so UPI Lite and banking apps work cleanly"
            right={
              <TouchableOpacity
                onPress={() => {
                  void handleDisableForBankingApps();
                }}
                accessibilityRole="button"
                accessibilityLabel="Disable accessibility and overlays for UPI and banking apps"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={[styles.actionText, { color: theme.accentPrimary }]}>
                  Disable Now
                </Text>
              </TouchableOpacity>
            }
            last
          />
        </SettingsSection>
      ) : null}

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
