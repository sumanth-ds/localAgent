import React from 'react';
import {
  Alert,
  AppState,
  Platform,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsHeader } from '../../../presentation/screens/settings/SettingsHeader';
import { SettingsRow, SettingsSection } from '../../../presentation/screens/settings/SettingsList';
import { SettingsScrollView } from '../../../presentation/screens/settings/SettingsScrollView';
import { useSpeechPreferencesStore, type EnginePreference, type PerformanceProfile } from '../../../state/useSpeechPreferencesStore';
import type { SpeechRecognitionLanguage, SpeechRecognitionLanguageSupport } from '../../../../modules/expo-voice-service/src';
import ExpoVoiceService from '../../../../modules/expo-voice-service/src';

interface SpeechSettingsScreenProps {
  onBack: () => void;
}

const ENGINE_LABELS: Record<EnginePreference, string> = {
  automatic: 'Automatic',
  android: 'Android (System)',
  'sherpa-onnx': 'Local (Offline)',
};

const PERFORMANCE_LABELS: Record<PerformanceProfile, string> = {
  battery: 'Battery Saver',
  balanced: 'Balanced',
  quality: 'High Quality',
};

export const SpeechSettingsScreen: React.FC<SpeechSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { preferences, setPreferences } = useSpeechPreferencesStore();

  const [languageSupport, setLanguageSupport] = React.useState<SpeechRecognitionLanguageSupport | null>(null);
  const [isLoadingLanguages, setIsLoadingLanguages] = React.useState(false);
  const [languageError, setLanguageError] = React.useState('');
  const [downloadStates, setDownloadStates] = React.useState<Record<string, { status: string; progress?: number }>>({});

  const refreshLanguages = React.useCallback(async () => {
    if (!ExpoVoiceService || Platform.OS !== 'android') return;
    setIsLoadingLanguages(true);
    setLanguageError('');
    try {
      const result = await ExpoVoiceService.getSpeechRecognitionLanguages();
      setLanguageSupport(result);
    } catch (err) {
      setLanguageError(err instanceof Error ? err.message : 'Could not load speech languages.');
    } finally {
      setIsLoadingLanguages(false);
    }
  }, []);

  React.useEffect(() => {
    void refreshLanguages();
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshLanguages();
    });
    const downloadSub = ExpoVoiceService?.addListener?.('onSpeechModelDownload', (event: {
      language?: string;
      status?: string;
      progress?: number;
      message?: string;
    }) => {
      if (!event.language || !event.status) return;
      setDownloadStates((cur) => ({
        ...cur,
        [event.language as string]: { status: event.status as string, progress: event.progress },
      }));
      if (event.status === 'error') setLanguageError(event.message || 'Language download failed.');
      if (event.status === 'installed') void refreshLanguages();
    });
    return () => {
      appStateSub.remove();
      downloadSub?.remove();
    };
  }, [refreshLanguages]);

  const showEnginePicker = () => {
    const options: EnginePreference[] = ['automatic', 'android', 'sherpa-onnx'];
    Alert.alert(
      'Speech Engine',
      'Choose which engine handles speech recognition.',
      [
        ...options.map((option) => ({
          text: ENGINE_LABELS[option] + (preferences.enginePreference === option ? ' ✓' : ''),
          onPress: () => setPreferences({ enginePreference: option }),
        })),
        { text: 'Cancel', style: 'cancel' as const },
      ],
    );
  };

  const showPerformancePicker = () => {
    const options: PerformanceProfile[] = ['battery', 'balanced', 'quality'];
    Alert.alert(
      'Performance Profile',
      'Balance processing speed against battery usage.',
      [
        ...options.map((option) => ({
          text: PERFORMANCE_LABELS[option] + (preferences.performanceProfile === option ? ' ✓' : ''),
          onPress: () => setPreferences({ performanceProfile: option }),
        })),
        { text: 'Cancel', style: 'cancel' as const },
      ],
    );
  };

  const showLanguagePicker = () => {
    if (!languageSupport) {
      Alert.alert('Languages Unavailable', languageError || 'Language list is not loaded yet.');
      return;
    }
    const installed = languageSupport.languages.filter((l) => l.status === 'installed');
    if (installed.length === 0) {
      Alert.alert(
        'No Offline Languages',
        'Download an offline language model below to enable local recognition.',
      );
      return;
    }
    Alert.alert(
      'Recognition Language',
      'Choose a language for speech recognition.',
      [
        ...installed.map((lang) => ({
          text: `${lang.name}${preferences.language === lang.tag ? ' ✓' : ''}`,
          onPress: () => setPreferences({ language: lang.tag }),
        })),
        { text: 'Cancel', style: 'cancel' as const },
      ],
    );
  };

  const downloadLanguage = async (lang: SpeechRecognitionLanguage) => {
    setDownloadStates((cur) => ({ ...cur, [lang.tag]: { status: 'downloading', progress: 0 } }));
    try {
      const started = await ExpoVoiceService?.downloadSpeechRecognitionLanguage?.(lang.tag);
      if (!started) {
        setDownloadStates((cur) => ({ ...cur, [lang.tag]: { status: 'error' } }));
        setLanguageError(`Could not start download for ${lang.name}. Check Android speech settings.`);
      }
    } catch (err) {
      setDownloadStates((cur) => ({ ...cur, [lang.tag]: { status: 'error' } }));
      setLanguageError(err instanceof Error ? err.message : `Could not download ${lang.name}.`);
    }
  };

  const modelDisplayName =
    preferences.enginePreference === 'sherpa-onnx'
      ? `Sherpa-ONNX · ${preferences.language}`
      : preferences.enginePreference === 'android'
      ? 'Not configured'
      : `Auto · ${preferences.language}`;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Speech"
        subtitle="Recognition engine and language preferences"
        onBack={onBack}
      />

      <SettingsScrollView>
        {/* Engine */}
        <SettingsSection title="Engine">
          <SettingsRow
            icon="mic"
            title="Engine preference"
            description={ENGINE_LABELS[preferences.enginePreference]}
            onPress={showEnginePicker}
            accessibilityLabel={`Speech engine: ${ENGINE_LABELS[preferences.enginePreference]}`}
            last
          />
        </SettingsSection>

        {/* Language */}
        <SettingsSection title="Language">
          <SettingsRow
            icon="volume"
            title="Recognition language"
            description={isLoadingLanguages ? 'Loading…' : preferences.language}
            onPress={showLanguagePicker}
            accessibilityLabel={`Recognition language: ${preferences.language}`}
          />
          {Platform.OS === 'android' && languageSupport ? (
            <View style={styles.languageList}>
              {languageSupport.languages.map((lang) => {
                const dl = downloadStates[lang.tag];
                const effectiveStatus = dl?.status ?? lang.status;
                const isDownloading = effectiveStatus === 'downloading' || effectiveStatus === 'pending';
                const actionLabel =
                  effectiveStatus === 'installed'
                    ? preferences.language === lang.tag
                      ? 'Selected'
                      : 'Use'
                    : isDownloading
                    ? typeof dl?.progress === 'number'
                      ? `Downloading ${dl.progress}%`
                      : 'Queued'
                    : effectiveStatus === 'error'
                    ? 'Retry'
                    : 'Download';

                return (
                  <View
                    key={lang.tag}
                    style={[styles.langRow, { borderTopColor: theme.border }]}
                  >
                    <View style={styles.langInfo}>
                      <Text style={[styles.langName, { color: theme.textPrimary }]}>
                        {lang.name}
                      </Text>
                      <Text style={[styles.langTag, { color: theme.textMuted }]}>
                        {lang.tag} · {effectiveStatus}
                      </Text>
                    </View>
                    <TouchableOpacity
                      disabled={isDownloading}
                      onPress={() => {
                        if (effectiveStatus === 'installed') {
                          setPreferences({ language: lang.tag });
                        } else {
                          void downloadLanguage(lang);
                        }
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`${actionLabel} ${lang.name}`}
                    >
                      <Text
                        style={[
                          styles.langAction,
                          {
                            color: isDownloading
                              ? theme.textMuted
                              : theme.accentPrimary,
                          },
                        ]}
                      >
                        {actionLabel}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
              {languageError ? (
                <Text style={[styles.errorText, { color: theme.accentDanger }]}>
                  {languageError}
                </Text>
              ) : null}
            </View>
          ) : null}
        </SettingsSection>

        {/* Privacy */}
        <SettingsSection title="Privacy">
          <SettingsRow
            icon="mic"
            title="Offline Only Mode"
            description="Block all cloud speech services"
            right={
              <Switch
                value={preferences.offlineOnly}
                onValueChange={(val) => setPreferences({ offlineOnly: val })}
                thumbColor={preferences.offlineOnly ? theme.accentPrimary : '#666'}
                trackColor={{ false: '#333', true: theme.activeTabBg }}
              />
            }
            footer={
              preferences.offlineOnly ? (
                <Text style={[styles.footerText, { color: theme.textMuted }]}>
                  Only offline engines will be used. Android system speech will be disabled.
                </Text>
              ) : undefined
            }
            last
          />
        </SettingsSection>

        {/* Performance */}
        <SettingsSection title="Performance">
          <SettingsRow
            icon="volume"
            title="Performance profile"
            description={PERFORMANCE_LABELS[preferences.performanceProfile]}
            onPress={showPerformancePicker}
            accessibilityLabel={`Performance profile: ${PERFORMANCE_LABELS[preferences.performanceProfile]}`}
            last
          />
        </SettingsSection>

        {/* Active Model */}
        <SettingsSection title="Active Model">
          <SettingsRow
            title="Selected model"
            description={modelDisplayName}
            last
          />
        </SettingsSection>
      </SettingsScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  languageList: {
    paddingBottom: 8,
  },
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 52,
    gap: 12,
    paddingHorizontal: 4,
  },
  langInfo: {
    flex: 1,
  },
  langName: {
    fontSize: 14,
    fontWeight: '600',
  },
  langTag: {
    fontSize: 12,
    marginTop: 2,
  },
  langAction: {
    fontSize: 13,
    fontWeight: '700',
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  footerText: {
    fontSize: 12,
    lineHeight: 16,
  },
  errorText: {
    fontSize: 12,
    lineHeight: 16,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
});
