import React from 'react';
import { View, Text, StyleSheet, Switch, TouchableOpacity, Alert, AppState, Platform } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme } from '../../../constants/DesignTokens';
import ExpoVoiceService from '../../../../modules/expo-voice-service/src';
import type { SpeechRecognitionLanguage, SpeechRecognitionLanguageSupport } from '../../../../modules/expo-voice-service/src';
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
  const [languageSupport, setLanguageSupport] = React.useState<SpeechRecognitionLanguageSupport | null>(null);
  const [isLoadingLanguages, setIsLoadingLanguages] = React.useState(false);
  const [languageError, setLanguageError] = React.useState('');
  const [downloadStates, setDownloadStates] = React.useState<Record<string, { status: string; progress?: number }>>({});

  const refreshSpeechLanguages = React.useCallback(async () => {
    if (Platform.OS !== 'android' || !ExpoVoiceService) return;
    setIsLoadingLanguages(true);
    setLanguageError('');
    try {
      setLanguageSupport(await ExpoVoiceService.getSpeechRecognitionLanguages());
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load speech languages.';
      setLanguageError(message);
    } finally {
      setIsLoadingLanguages(false);
    }
  }, []);

  React.useEffect(() => {
    const refresh = () => setIsDefaultAssistant(ExpoVoiceService?.isDefaultVoiceAssistant?.() || false);
    refresh();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    return () => subscription.remove();
  }, []);

  React.useEffect(() => {
    void refreshSpeechLanguages();
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshSpeechLanguages();
    });
    const downloadSubscription = ExpoVoiceService?.addListener('onSpeechModelDownload', (event: {
      language?: string;
      status?: string;
      progress?: number;
      message?: string;
    }) => {
      if (!event.language || !event.status) return;
      setDownloadStates((current) => ({
        ...current,
        [event.language as string]: { status: event.status as string, progress: event.progress },
      }));
      if (event.status === 'error') setLanguageError(event.message || 'Speech language download failed.');
      if (event.status === 'installed') void refreshSpeechLanguages();
    });
    return () => {
      appStateSubscription.remove();
      downloadSubscription?.remove();
    };
  }, [refreshSpeechLanguages]);

  const chooseSystemAssistant = async () => {
    const opened = await ExpoVoiceService?.openVoiceAssistantSettings?.();
    if (!opened) Alert.alert('Assistant settings unavailable', 'This Android version does not expose voice assistant selection.');
  };

  const selectSpeechLanguage = async (language: string) => {
    try {
      const saved = await ExpoVoiceService?.setSpeechRecognitionLanguage?.(language);
      if (saved === false) {
        setLanguageError('Could not save the selected speech language.');
        return false;
      }
      updateConfig({ speechRecognitionLanguage: language });
      setLanguageError('');
      return true;
    } catch (error) {
      setLanguageError(error instanceof Error ? error.message : 'Could not save the selected speech language.');
      return false;
    }
  };

  const downloadSpeechLanguage = async (language: SpeechRecognitionLanguage) => {
    setLanguageError('');
    if (!(await selectSpeechLanguage(language.tag))) return;
    setDownloadStates((current) => ({ ...current, [language.tag]: { status: 'downloading', progress: 0 } }));
    try {
      const started = await ExpoVoiceService?.downloadSpeechRecognitionLanguage?.(language.tag);
      if (!started) {
        setDownloadStates((current) => ({ ...current, [language.tag]: { status: 'error' } }));
        setLanguageError(`Could not start the ${language.name} offline model download. Check Android speech settings.`);
      }
    } catch (error) {
      setDownloadStates((current) => ({ ...current, [language.tag]: { status: 'error' } }));
      setLanguageError(error instanceof Error ? error.message : `Could not download ${language.name}.`);
    }
  };

  const openSpeechSettings = async () => {
    try {
      const opened = await ExpoVoiceService?.openSpeechRecognitionSettings?.();
      if (!opened) setLanguageError('Android speech recognition settings are unavailable on this device.');
    } catch (error) {
      setLanguageError(error instanceof Error ? error.message : 'Android speech settings could not be opened.');
    }
  };

  const selectedLanguage = config.speechRecognitionLanguage || languageSupport?.defaultLanguage || '';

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

        {Platform.OS === 'android' ? (
          <SettingsSection title="Speech recognition languages">
            <View style={styles.languageInfo}>
              <Text style={[styles.rowSubtitle, { color: theme.textSecondary }]}>
                Download your device’s offline speech model for the language you speak. Recognition stays on-device after installation; available languages depend on Android’s speech service.
              </Text>
              <TouchableOpacity onPress={() => void selectSpeechLanguage('')} accessibilityRole="button">
                <Text style={[styles.languageAction, { color: selectedLanguage === languageSupport?.defaultLanguage ? theme.accentPrimary : theme.textMuted }]}>
                  {selectedLanguage === languageSupport?.defaultLanguage ? 'System default selected' : 'Use system default'}
                </Text>
              </TouchableOpacity>
              {isLoadingLanguages ? <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>Checking available offline languages…</Text> : null}
              {languageSupport?.languages.map((language) => {
                const download = downloadStates[language.tag];
                const status = download?.status || language.status;
                const selected = selectedLanguage === language.tag;
                const action = status === 'installed'
                  ? selected ? 'Selected' : 'Use'
                  : status === 'pending' || status === 'downloading'
                    ? status === 'downloading' && typeof download?.progress === 'number'
                      ? `Downloading ${download.progress}%`
                      : 'Download queued'
                    : status === 'error' ? 'Retry' : 'Download';
                return (
                  <View key={language.tag} style={[styles.languageRow, { borderTopColor: theme.border }]}>
                    <View style={styles.languageName}>
                      <Text style={[styles.languageTitle, { color: theme.textPrimary }]}>{language.name}</Text>
                      <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>{language.tag}</Text>
                    </View>
                    <TouchableOpacity
                      disabled={status === 'pending' || status === 'downloading'}
                      onPress={() => status === 'installed'
                        ? void selectSpeechLanguage(language.tag)
                        : void downloadSpeechLanguage(language)}
                      accessibilityRole="button"
                      accessibilityLabel={`${action} ${language.name} offline speech model`}
                    >
                      <Text style={[styles.languageAction, { color: theme.accentPrimary }]}>
                        {action}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
              {languageSupport?.available && languageSupport.languages.length === 0 ? (
                <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
                  The installed Android speech service did not report downloadable offline languages.
                </Text>
              ) : null}
              {languageError || languageSupport?.message ? (
                <Text style={[styles.rowSubtitle, { color: languageError ? theme.accentDanger : theme.textMuted }]}>
                  {languageError || languageSupport?.message}
                </Text>
              ) : null}
              {languageSupport?.available === false || (!languageSupport && !!languageError) ||
              (languageSupport?.available && languageSupport.languages.length === 0) ? (
                <TouchableOpacity onPress={() => void openSpeechSettings()} accessibilityRole="button">
                  <Text style={[styles.languageAction, { color: theme.accentPrimary }]}>Open Android speech settings</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </SettingsSection>
        ) : null}

        <SettingsSection title="Voice wake-up">
          <SettingsRow icon="mic" title="Wake phrase: Hey Agent" description="On-device detection while enabled" right={<Switch value={config.wakeWordEnabled} onValueChange={(val) => updateConfig({ wakeWordEnabled: val })} thumbColor={config.wakeWordEnabled ? theme.accentPrimary : '#666'} trackColor={{ false: '#333', true: theme.activeTabBg }} />} footer={<Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>Stays armed for repeat wake-ups until turned off. Android shows a microphone notification when notifications are allowed. Select K Voice as your Android assistant for system-wide wake-up.</Text>} />
          {Platform.OS === 'android' ?           <SettingsRow icon="mic" title="Android assistant" description={isDefaultAssistant ? 'Selected · cross-app wake enabled' : 'Required for system-wide wake-up'} right={<TouchableOpacity onPress={chooseSystemAssistant} accessibilityRole="button"><Text style={[styles.actionText, { color: theme.accentPrimary }]}>{isDefaultAssistant ? 'Manage' : 'Choose'}</Text></TouchableOpacity>} footer={!isDefaultAssistant ? <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>Open Default apps → Digital assistant app → choose K Voice. System-wide wake will not work until K Voice is selected. Lock-screen and background behavior also depend on Android and battery settings.</Text> : undefined} last /> : null}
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
  languageInfo: {
    paddingBottom: 10,
  },
  languageRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  languageName: {
    flex: 1,
  },
  languageTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  languageAction: {
    fontSize: 13,
    fontWeight: '700',
    paddingVertical: 8,
    paddingHorizontal: 4,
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
