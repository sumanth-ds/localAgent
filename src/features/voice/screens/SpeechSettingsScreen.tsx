/**
 * @file SpeechSettingsScreen.tsx
 * @description Comprehensive speech settings screen using custom UI modals.
 * Allows user to configure speech engine, offline enforcement, language, and performance profiles.
 */

import React from 'react';
import {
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
import {
  useSpeechPreferencesStore,
  type EnginePreference,
  type PerformanceProfile,
} from '../../../state/useSpeechPreferencesStore';
import type {
  SpeechRecognitionLanguage,
  SpeechRecognitionLanguageSupport,
} from '../../../../modules/expo-voice-service/src';
import ExpoVoiceService from '../../../../modules/expo-voice-service/src';
import {
  CustomOptionSelectModal,
  type SelectOptionItem,
} from '../../../presentation/components/CustomOptionSelectModal';
import {
  CustomPopupModal,
  type PopupAction,
} from '../../../presentation/components/CustomPopupModal';
import type { IconName } from '../../../presentation/components/AppIcon';
import { useSettingsStore } from '../../../state/useSettingsStore';

interface SpeechSettingsScreenProps {
  onBack: () => void;
  onOpenModelManager?: () => void;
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

export const SpeechSettingsScreen: React.FC<SpeechSettingsScreenProps> = ({
  onBack,
  onOpenModelManager,
}) => {
  const theme = useTheme();
  const { preferences, setPreferences } = useSpeechPreferencesStore();

  const [languageSupport, setLanguageSupport] =
    React.useState<SpeechRecognitionLanguageSupport | null>(null);
  const [isLoadingLanguages, setIsLoadingLanguages] = React.useState(false);
  const [languageError, setLanguageError] = React.useState('');
  const [downloadStates, setDownloadStates] = React.useState<
    Record<string, { status: string; progress?: number }>
  >({});

  // Custom UI Modals state
  const [activePicker, setActivePicker] = React.useState<
    'engine' | 'performance' | 'language' | null
  >(null);
  const [popupModal, setPopupModal] = React.useState<{
    visible: boolean;
    title: string;
    message?: string;
    icon?: IconName;
    iconColor?: string;
    actions: PopupAction[];
  }>({
    visible: false,
    title: '',
    actions: [],
  });

  const showPopup = (
    title: string,
    message: string,
    icon: IconName = 'check',
    iconColor?: string
  ) => {
    setPopupModal({
      visible: true,
      title,
      message,
      icon,
      iconColor,
      actions: [
        {
          text: 'Got it',
          style: 'primary',
          onPress: () => setPopupModal((prev) => ({ ...prev, visible: false })),
        },
      ],
    });
  };

  const refreshLanguages = React.useCallback(async () => {
    if (!ExpoVoiceService || Platform.OS !== 'android') return;
    setIsLoadingLanguages(true);
    setLanguageError('');
    try {
      const result = await ExpoVoiceService.getSpeechRecognitionLanguages();
      setLanguageSupport(result);
    } catch (err) {
      setLanguageError(
        err instanceof Error ? err.message : 'Could not load speech languages.'
      );
    } finally {
      setIsLoadingLanguages(false);
    }
  }, []);

  React.useEffect(() => {
    void refreshLanguages();
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshLanguages();
    });
    const downloadSub = ExpoVoiceService?.addListener?.(
      'onSpeechModelDownload',
      (event: {
        language?: string;
        status?: string;
        progress?: number;
        message?: string;
      }) => {
        if (!event.language || !event.status) return;
        setDownloadStates((cur) => ({
          ...cur,
          [event.language as string]: {
            status: event.status as string,
            progress: event.progress,
          },
        }));
        if (event.status === 'error') {
          setLanguageError(event.message || 'Language download failed.');
        }
        if (event.status === 'installed') void refreshLanguages();
      }
    );
    return () => {
      appStateSub.remove();
      downloadSub?.remove();
    };
  }, [refreshLanguages]);

  // Options for Engine Picker Modal
  const engineOptions: SelectOptionItem[] = [
    {
      key: 'automatic',
      label: 'Automatic',
      description: 'Intelligently chooses Android or local Sherpa based on network & language',
      selected: preferences.enginePreference === 'automatic',
      badge: 'Recommended',
    },
    {
      key: 'android',
      label: 'Android SpeechRecognizer',
      description: 'Uses the system-provided Google speech recognition service',
      selected: preferences.enginePreference === 'android',
    },
    {
      key: 'sherpa-onnx',
      label: 'Local Sherpa-ONNX',
      description: '100% private, on-device streaming recognition with zero cloud egress',
      selected: preferences.enginePreference === 'sherpa-onnx',
      badge: 'Offline',
    },
  ];

  // Options for Performance Picker Modal
  const performanceOptions: SelectOptionItem[] = [
    {
      key: 'battery',
      label: 'Battery Saver',
      description: 'Prefers smallest quantized models, minimizes background CPU and battery drain',
      selected: preferences.performanceProfile === 'battery',
    },
    {
      key: 'balanced',
      label: 'Balanced',
      description: 'Optimal balance of fast recognition latency and accurate speech transcription',
      selected: preferences.performanceProfile === 'balanced',
      badge: 'Default',
    },
    {
      key: 'quality',
      label: 'High Quality',
      description: 'Utilizes larger parameter models for maximum speech recognition accuracy',
      selected: preferences.performanceProfile === 'quality',
    },
  ];

  // Options for Language Picker Modal
  const getLanguageOptions = (): SelectOptionItem[] => {
    if (!languageSupport || languageSupport.languages.length === 0) {
      return [
        {
          key: 'en-IN',
          label: 'English (India)',
          description: 'Default language',
          selected: preferences.language === 'en-IN',
        },
        {
          key: 'en-US',
          label: 'English (US)',
          description: 'Standard English',
          selected: preferences.language === 'en-US',
        },
        {
          key: 'hi-IN',
          label: 'Hindi (India)',
          description: 'Hindi speech recognition',
          selected: preferences.language === 'hi-IN',
        },
      ];
    }

    return languageSupport.languages.map((l) => ({
      key: l.tag,
      label: l.name,
      description: `Locale: ${l.tag} (${l.status === 'installed' ? 'On-device' : 'Downloadable'})`,
      selected: preferences.language === l.tag,
      badge: l.status === 'installed' ? 'Installed' : undefined,
    }));
  };

  const handleSelectEngine = (key: string) => {
    setPreferences({ enginePreference: key as EnginePreference });
  };

  const handleSelectPerformance = (key: string) => {
    setPreferences({ performanceProfile: key as PerformanceProfile });
  };

  const handleSelectLanguage = (key: string) => {
    setPreferences({ language: key });
    useSettingsStore.getState().updateConfig({ speechRecognitionLanguage: key });
  };

  const downloadLanguage = async (lang: SpeechRecognitionLanguage) => {
    if (!ExpoVoiceService) return;
    setDownloadStates((cur) => ({
      ...cur,
      [lang.tag]: { status: 'downloading', progress: 0 },
    }));
    try {
      const started = await ExpoVoiceService.downloadSpeechRecognitionLanguage(lang.tag);
      if (started === false) {
        setDownloadStates((cur) => ({
          ...cur,
          [lang.tag]: { status: 'error' },
        }));
        showPopup(
          'Offline Pack Unavailable',
          `Android Speech Services on this device does not support in-app offline downloading for ${lang.name}. You can install language packs in Android Settings or use Local Sherpa-ONNX for full offline speech recognition.`,
          'alert',
          theme.accentDanger
        );
        return;
      }
      showPopup('Download Started', `Downloading offline language pack for ${lang.name}...`);
    } catch (err) {
      setDownloadStates((cur) => ({
        ...cur,
        [lang.tag]: { status: 'error' },
      }));
      showPopup(
        'Download Failed',
        err instanceof Error ? err.message : 'Could not download language.',
        'alert',
        theme.accentDanger
      );
    }
  };

  const modelDisplayName =
    preferences.selectedModelId ??
    (preferences.enginePreference === 'sherpa-onnx'
      ? 'English – Zipformer 20M (INT8)'
      : 'Managed by Android ASR');

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Speech Recognition"
        subtitle="Engine, languages, offline mode & performance"
        onBack={onBack}
      />

      <SettingsScrollView>
        {/* Engine Selection */}
        <SettingsSection title="Engine Selection">
          <SettingsRow
            icon="sliders"
            title="Speech Engine"
            description={ENGINE_LABELS[preferences.enginePreference]}
            onPress={() => setActivePicker('engine')}
            last
          />
        </SettingsSection>

        {/* Recognition Language */}
        <SettingsSection title="Language">
          <SettingsRow
            icon="chat"
            title="Primary Language"
            description={preferences.language || 'System default (en-IN)'}
            onPress={() => setActivePicker('language')}
            last
          />
        </SettingsSection>

        {/* Privacy & Offline */}
        <SettingsSection title="Privacy">
          <SettingsRow
            icon="shield"
            title="Offline Only Mode"
            description="Strictly reject remote cloud recognition. Requires on-device model."
            right={
              <Switch
                value={preferences.offlineOnly}
                onValueChange={(val) => {
                  setPreferences({ offlineOnly: val });
                  if (val && preferences.enginePreference === 'automatic') {
                    setPreferences({ enginePreference: 'sherpa-onnx' });
                  }
                }}
                thumbColor={preferences.offlineOnly ? theme.accentPrimary : '#666'}
                trackColor={{ false: '#333', true: theme.activeTabBg }}
              />
            }
            last
          />
        </SettingsSection>

        {/* Performance Profile */}
        <SettingsSection title="Performance Profile">
          <SettingsRow
            icon="cpu"
            title="Hardware Profile"
            description={PERFORMANCE_LABELS[preferences.performanceProfile]}
            onPress={() => setActivePicker('performance')}
            last
          />
        </SettingsSection>

        {/* Active Local Model */}
        <SettingsSection title="Offline Models">
          <SettingsRow
            icon="hard-drive"
            title="Active Speech Model"
            description={modelDisplayName + (onOpenModelManager ? ' (Tap to manage)' : '')}
            onPress={onOpenModelManager}
            last
          />
        </SettingsSection>

        {/* Android Language Packs List */}
        {preferences.enginePreference !== 'sherpa-onnx' && languageSupport && languageSupport.languages.length > 0 && (
          <SettingsSection title="Android System Language Packs">
            <View style={styles.languageInfo}>
              <Text style={[styles.rowSubtitle, { color: theme.textSecondary }]}>
                Google Speech Services language packs installed on this device:
              </Text>
              {languageSupport.languages.map((lang) => {
                const isSelected = preferences.language === lang.tag;
                const dlState = downloadStates[lang.tag];
                const isDownloading = dlState?.status === 'downloading';
                const isInstalled = lang.status === 'installed' || dlState?.status === 'installed';

                return (
                  <View
                    key={lang.tag}
                    style={[styles.languageRow, { borderTopColor: theme.border }]}
                  >
                    <View style={styles.languageName}>
                      <Text style={[styles.languageTitle, { color: theme.textPrimary }]}>
                        {lang.name}
                      </Text>
                      <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>
                        {lang.tag} · {isInstalled ? 'Installed' : 'Cloud service'}
                      </Text>
                    </View>

                    {isInstalled ? (
                      <TouchableOpacity
                        style={[
                          styles.actionBadge,
                          {
                            backgroundColor: isSelected
                              ? theme.surfaceElevated
                              : 'transparent',
                            borderColor: isSelected
                              ? theme.accentPrimary
                              : theme.border,
                          },
                        ]}
                        onPress={() => handleSelectLanguage(lang.tag)}
                      >
                        <Text
                          style={[
                            styles.actionBadgeText,
                            {
                              color: isSelected
                                ? theme.accentPrimary
                                : theme.textSecondary,
                            },
                          ]}
                        >
                          {isSelected ? 'Active ✓' : 'Use'}
                        </Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={[
                          styles.actionBadge,
                          {
                            backgroundColor: theme.surfaceElevated,
                            borderColor: theme.border,
                          },
                        ]}
                        onPress={() => void downloadLanguage(lang)}
                        disabled={isDownloading}
                      >
                        <Text
                          style={[
                            styles.actionBadgeText,
                            { color: theme.accentPrimary },
                          ]}
                        >
                          {isDownloading ? 'Downloading...' : 'Download'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </View>
          </SettingsSection>
        )}
      </SettingsScrollView>

      {/* Custom Picker Modals */}
      <CustomOptionSelectModal
        visible={activePicker === 'engine'}
        title="Speech Recognition Engine"
        subtitle="Choose how speech is converted to text"
        icon="sliders"
        options={engineOptions}
        onSelect={handleSelectEngine}
        onClose={() => setActivePicker(null)}
      />

      <CustomOptionSelectModal
        visible={activePicker === 'performance'}
        title="Performance Profile"
        subtitle="Tune speed vs battery consumption"
        icon="cpu"
        options={performanceOptions}
        onSelect={handleSelectPerformance}
        onClose={() => setActivePicker(null)}
      />

      <CustomOptionSelectModal
        visible={activePicker === 'language'}
        title="Recognition Language"
        subtitle="Select spoken language"
        icon="chat"
        options={getLanguageOptions()}
        onSelect={handleSelectLanguage}
        onClose={() => setActivePicker(null)}
      />

      {/* Custom Popup Modal for alerts & notices */}
      <CustomPopupModal
        visible={popupModal.visible}
        title={popupModal.title}
        message={popupModal.message}
        icon={popupModal.icon}
        iconColor={popupModal.iconColor}
        actions={popupModal.actions}
        onDismiss={() => setPopupModal((prev) => ({ ...prev, visible: false }))}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  languageInfo: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  rowSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 8,
  },
  languageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  languageName: {
    flex: 1,
  },
  languageTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  actionBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    minWidth: 70,
    alignItems: 'center',
  },
  actionBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
