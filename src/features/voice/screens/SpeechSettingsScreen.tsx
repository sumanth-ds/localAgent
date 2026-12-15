import React, { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  NativeModules,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme, SettingsTypography, DesignTokens } from '../../../shared/theme';
import { SettingsHeader } from '../../../presentation/screens/settings/SettingsHeader';
import { SettingsRow, SettingsSection } from '../../../presentation/screens/settings/SettingsList';
import { SettingsScrollView } from '../../../presentation/screens/settings/SettingsScrollView';
import {
  SettingsSegmentedControl,
  SettingsStatusBadge,
  SettingsSwitch,
  type SegmentedOption,
} from '../../../presentation/screens/settings/components';
import {
  useSpeechPreferencesStore,
  type EnginePreference,
  type PerformanceProfile,
} from '../../../state/useSpeechPreferencesStore';
import { Logger } from '../../../engine/diagnostics/Logger';
import type {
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
import { AppIcon, type IconName } from '../../../presentation/components/AppIcon';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { AudioFeedbackManager } from '../../../engine/voice/AudioFeedbackManager';
import { SpeechModelCatalog } from '../../../speech/models/SpeechModelCatalog';
import { SpeechModelRepository } from '../../../speech/models/SpeechModelRepository';
import { SpeechModelDownloader, type DownloadProgress } from '../../../speech/models/SpeechModelDownloader';
import { getModelDir } from '../../../speech/models/SpeechModelStorage';
import { SherpaSpeechEngine } from '../../../engine/voice/SherpaSpeechEngine';

interface SpeechSettingsScreenProps {
  onBack: () => void;
  onOpenModelManager?: () => void;
}

const PERFORMANCE_LABELS: Record<PerformanceProfile, string> = {
  battery: 'Battery Saver',
  balanced: 'Balanced',
  quality: 'High Quality',
};

const OFFLINE_MODELS = [
  {
    id: 'sherpa-zipformer-en-20m-int8',
    name: 'English – Zipformer 20M (INT8)',
    size: '20 MB',
    lang: 'en-US, en-IN',
    hw: 'ARM NEON CPU',
    primaryLang: 'en-IN',
  },
  {
    id: 'sherpa-zipformer-hi-int8',
    name: 'Hindi – Zipformer (INT8)',
    size: '32 MB',
    lang: 'hi-IN',
    hw: 'ARM NEON CPU',
    primaryLang: 'hi-IN',
  },
  {
    id: 'sherpa-zipformer-te-int8',
    name: 'Telugu – Zipformer (INT8)',
    size: '34 MB',
    lang: 'te-IN',
    hw: 'ARM NEON CPU',
    primaryLang: 'te-IN',
  },
  {
    id: 'sherpa-indicconformer-te-int8',
    name: 'Telugu – AI4Bharat IndicConformer (INT8)',
    size: '120 MB',
    lang: 'te-IN',
    hw: 'NeMo CTC ONNX',
    primaryLang: 'te-IN',
  },
  {
    id: 'sherpa-indicconformer-hi-int8',
    name: 'Hindi – AI4Bharat IndicConformer (INT8)',
    size: '120 MB',
    lang: 'hi-IN',
    hw: 'NeMo CTC ONNX',
    primaryLang: 'hi-IN',
  },
  {
    id: 'sherpa-whisper-small-int8',
    name: 'Multilingual – Whisper Small (INT8 · Translate)',
    size: '375 MB',
    lang: 'en-IN, hi-IN, te-IN',
    hw: 'Whisper ONNX',
    primaryLang: undefined,
  },
];

export const SpeechSettingsScreen: React.FC<SpeechSettingsScreenProps> = ({
  onBack,
  onOpenModelManager: _onOpenModelManager,
}) => {
  const theme = useTheme();
  const { preferences, setPreferences } = useSpeechPreferencesStore();
  const {
    audioFeedbackEnabled,
    setAudioFeedback,
    silentMicrophoneMode,
    micStartSoundEnabled,
    micStopSoundEnabled,
    recordingNotificationSoundEnabled,
    generalNotificationSoundEnabled,
    setSilentMicrophoneMode,
    setMicStartSoundEnabled,
    setMicStopSoundEnabled,
    setRecordingNotificationSoundEnabled,
    setGeneralNotificationSoundEnabled,
  } = useSettingsStore();

  const syncPolicy = () => {
    void AudioFeedbackManager.getInstance().syncNativePolicy();
  };

  const [languageSupport, setLanguageSupport] =
    useState<SpeechRecognitionLanguageSupport | null>(null);
  const [downloadStates, setDownloadStates] = useState<
    Record<string, { status: string; progress?: number }>
  >({});
  const [installedModels, setInstalledModels] = useState<Set<string>>(new Set());
  const [activePicker, setActivePicker] = useState<'performance' | 'language' | null>(null);

  const [popupModal, setPopupModal] = useState<{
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

  const refreshLanguages = useCallback(async () => {
    if (!ExpoVoiceService || Platform.OS !== 'android') return;
    try {
      const result = await ExpoVoiceService.getSpeechRecognitionLanguages();
      setLanguageSupport(result);
    } catch (e) {
      Logger.debug('SpeechSettingsScreen', 'getSpeechRecognitionLanguages failed', {
        error: e instanceof Error ? e.message : String(e),
      });
      // Ignored
    }
  }, []);

  const refreshInstalledModels = useCallback(async () => {
    try {
      const repo = new SpeechModelRepository();
      await repo.hydrate();
      setInstalledModels(new Set(repo.getInstalledModels()));
    } catch (e) {
      Logger.debug('SpeechSettingsScreen', 'SpeechModelRepository hydrate failed', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }, []);

  useEffect(() => {
    void refreshLanguages();
    void refreshInstalledModels();
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshLanguages();
        void refreshInstalledModels();
      }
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
        if (event.status === 'installed') void refreshLanguages();
      }
    );
    return () => {
      appStateSub.remove();
      downloadSub?.remove();
    };
  }, [refreshLanguages, refreshInstalledModels]);

  const performanceOptions: SelectOptionItem[] = [
    {
      key: 'battery',
      label: 'Battery Saver',
      description: 'Smallest footprint, lowest background CPU consumption',
      selected: preferences.performanceProfile === 'battery',
    },
    {
      key: 'balanced',
      label: 'Balanced',
      description: 'Optimal balance of fast latency and accurate transcription',
      selected: preferences.performanceProfile === 'balanced',
      badge: 'Default',
    },
    {
      key: 'quality',
      label: 'High Quality',
      description: 'Larger acoustic window for maximum speech accuracy',
      selected: preferences.performanceProfile === 'quality',
    },
  ];

  const getLanguageOptions = (): SelectOptionItem[] => {
    if (!languageSupport || languageSupport.languages.length === 0) {
      return [
        {
          key: 'en-IN',
          label: 'English (India)',
          selected: preferences.language === 'en-IN',
        },
        {
          key: 'en-US',
          label: 'English (US)',
          selected: preferences.language === 'en-US',
        },
        {
          key: 'hi-IN',
          label: 'Hindi (India)',
          selected: preferences.language === 'hi-IN',
        },
        {
          key: 'te-IN',
          label: 'Telugu (India)',
          selected: preferences.language === 'te-IN',
        },
      ];
    }

    return languageSupport.languages.map((l) => ({
      key: l.tag,
      label: l.name,
      description: l.status === 'installed' ? 'On-Device Pack' : 'Cloud/Downloadable',
      selected: preferences.language === l.tag,
      badge: l.status === 'installed' ? 'Installed' : undefined,
    }));
  };

  const handleSelectModel = async (modelId: string) => {
    const modelMeta = OFFLINE_MODELS.find((m) => m.id === modelId);
    const repo = new SpeechModelRepository();
    await repo.hydrate();

    if (repo.getState(modelId) !== 'READY') {
      const manifest = new SpeechModelCatalog().getById(modelId);
      if (!manifest) {
        showPopup('Model Unavailable', `Could not find manifest for ${modelId}.`);
        return;
      }
      setDownloadStates((prev) => ({
        ...prev,
        [modelId]: { status: 'downloading', progress: 0 },
      }));
      try {
        const destDir = getModelDir(manifest.id, manifest.version ?? '1.0.0');
        const downloader = new SpeechModelDownloader();
        await downloader.download(
          manifest.id,
          manifest.files,
          destDir,
          (p: DownloadProgress) => {
            setDownloadStates((prev) => ({
              ...prev,
              [modelId]: { status: 'downloading', progress: p.percentage },
            }));
          }
        );
        repo.setState(manifest.id, 'READY');
        await repo.persist();
        setInstalledModels((prev) => new Set(prev).add(manifest.id));
        setDownloadStates((prev) => ({
          ...prev,
          [modelId]: { status: 'installed', progress: 100 },
        }));
      } catch (err) {
        setDownloadStates((prev) => ({
          ...prev,
          [modelId]: { status: 'error' },
        }));
        showPopup(
          'Speech Model Download Failed',
          err instanceof Error ? err.message : 'Check your connection and try again.'
        );
        return;
      }
    }

    setPreferences({
      selectedModelId: modelId,
      enginePreference: 'sherpa-onnx',
      ...(modelMeta?.primaryLang ? { language: modelMeta.primaryLang } : {}),
    });
    await SherpaSpeechEngine.getInstance().ensureInitialized(
      modelMeta?.primaryLang || preferences.language
    );
    showPopup(
      'Active Speech Model Set',
      `${modelMeta?.name || modelId} is installed and active for offline speech.`
    );
  };

  const isSherpa = preferences.enginePreference === 'sherpa-onnx';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Speech & Audio"
        subtitle="How it listens & speaks"
        onBack={onBack}
      />

      <SettingsScrollView contentContainerStyle={styles.content}>
        {/* Active STT Engine Status Banner */}
        <SettingsSection>
          <View
            style={[
              styles.statusBanner,
              { backgroundColor: theme.surface, borderColor: theme.cardBorder },
            ]}
          >
            <View style={styles.bannerTop}>
              <View style={[styles.iconBox, { backgroundColor: theme.activeTabBg }]}>
                <AppIcon name="mic" size={20} color={theme.accentPrimary} />
              </View>
              <View style={styles.bannerInfo}>
                <Text style={[styles.bannerTitle, { color: theme.textPrimary }]}>
                  {isSherpa ? 'Local Sherpa-ONNX Engine' : 'Android Speech Services'}
                </Text>
                <Text style={[styles.bannerSubtitle, { color: theme.textSecondary }]}>
                  {isSherpa ? '100% On-Device · Strict Air-Gap' : 'System Native Recognizer'}
                </Text>
              </View>
              <SettingsStatusBadge
                label={isSherpa ? 'Offline' : 'System'}
                tone={isSherpa ? 'secondary' : 'primary'}
              />
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.bannerBottom}>
              <View style={styles.bottomCol}>
                <Text style={[styles.bottomLabel, { color: theme.textMuted }]}>Acoustic Model</Text>
                <Text style={[styles.bottomValue, { color: theme.textPrimary }]}>
                  {(() => {
                    const activeId = preferences.selectedModelId || 'sherpa-zipformer-en-20m-int8';
                    if (!installedModels.has(activeId)) {
                      return installedModels.size === 0 ? 'Not downloaded' : 'Select a model';
                    }
                    return OFFLINE_MODELS.find((m) => m.id === activeId)?.name || activeId;
                  })()}
                </Text>
              </View>
              <View style={[styles.bottomCol, { alignItems: 'flex-end' }]}>
                <Text style={[styles.bottomLabel, { color: theme.textMuted }]}>Hardware Delegate</Text>
                <Text style={[styles.bottomValue, { color: theme.accentPrimary }]}>
                  CPU (ARM NEON)
                </Text>
              </View>
            </View>
          </View>
        </SettingsSection>

        {/* Voice Input */}
        <SettingsSection title="Voice Input">
          <View style={styles.segmentedWrapper}>
            <SettingsSegmentedControl
              options={
                [
                  { value: 'automatic', label: 'Auto' },
                  { value: 'sherpa-onnx', label: 'Offline Sherpa' },
                  { value: 'android', label: 'Android' },
                ] as readonly SegmentedOption<EnginePreference>[]
              }
              value={preferences.enginePreference}
              onChange={(engine) => setPreferences({ enginePreference: engine })}
            />
          </View>

          <SettingsRow
            icon="shield"
            title="Enforce Offline Only"
            description="Prevent all network audio streaming fallback"
            right={
              <SettingsSwitch
                value={preferences.offlineOnly}
                onValueChange={(val) => {
                  setPreferences({ offlineOnly: val });
                  if (val && preferences.enginePreference === 'automatic') {
                    setPreferences({ enginePreference: 'sherpa-onnx' });
                  }
                }}
              />
            }
          />
          <SettingsRow
            icon="cpu"
            title="Performance Profile"
            value={PERFORMANCE_LABELS[preferences.performanceProfile]}
            onPress={() => setActivePicker('performance')}
          />
          <SettingsRow
            icon="chat"
            title="Spoken Language"
            value={preferences.language || 'en-IN'}
            onPress={() => setActivePicker('language')}
            last
          />
        </SettingsSection>

        {/* Offline Speech Models (Sherpa-ONNX) */}
        <SettingsSection title="Offline Speech Models (Sherpa-ONNX)">
          {OFFLINE_MODELS.map((model, idx) => {
            const isInstalled = installedModels.has(model.id);
            const isActive =
              isInstalled &&
              (preferences.selectedModelId === model.id ||
                (!preferences.selectedModelId && model.id === 'sherpa-zipformer-en-20m-int8'));
            const dlState = downloadStates[model.id];
            const isDownloading = dlState?.status === 'downloading';

            return (
              <SettingsRow
                key={model.id}
                icon="hard-drive"
                title={model.name}
                description={`${model.size} · ${model.hw} · ${model.lang}`}
                value={isActive ? 'Active ✓' : undefined}
                right={
                  !isActive ? (
                    <TouchableOpacity
                      disabled={isDownloading}
                      onPress={() => void handleSelectModel(model.id)}
                      style={[styles.useButton, { backgroundColor: theme.chipBg }]}
                      accessibilityRole="button"
                      accessibilityLabel={`${isInstalled ? 'Use' : 'Download'} speech model ${model.name}`}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={[styles.useButtonText, { color: theme.accentPrimary }]}>
                        {isDownloading
                          ? `${dlState?.progress ?? 0}%`
                          : isInstalled
                            ? 'Use'
                            : 'Download'}
                      </Text>
                    </TouchableOpacity>
                  ) : undefined
                }
                last={idx === OFFLINE_MODELS.length - 1}
              />
            );
          })}
        </SettingsSection>

        {/* Voice Replies & TTS */}
        <SettingsSection title="Voice Output (TTS)">
          <SettingsRow
            icon="volume"
            title="Read Replies Aloud"
            description="Synthesize spoken response using on-device VITS"
            right={
              <SettingsSwitch
                value={audioFeedbackEnabled}
                onValueChange={setAudioFeedback}
              />
            }
          />
          <SettingsRow
            icon="zap"
            title="TTS Engine"
            value={
              preferences.enginePreference === 'sherpa-onnx'
                ? 'Sherpa-ONNX VITS'
                : 'Android System TTS'
            }
            description="Built-in system voice with zero external download"
            last
          />
        </SettingsSection>

        {/* Microphone & Sound Cues */}
        <SettingsSection title="Microphone & Sound Cues">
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
      </SettingsScrollView>

      {/* Picker Modals */}
      <CustomOptionSelectModal
        visible={activePicker === 'performance'}
        title="Performance Profile"
        subtitle="Tune speed vs battery consumption"
        icon="cpu"
        options={performanceOptions}
        onSelect={(key) => setPreferences({ performanceProfile: key as PerformanceProfile })}
        onClose={() => setActivePicker(null)}
      />

      <CustomOptionSelectModal
        visible={activePicker === 'language'}
        title="Recognition Language"
        subtitle="Select spoken language"
        icon="chat"
        options={getLanguageOptions()}
        onSelect={(key) => {
          setPreferences({ language: key });
          useSettingsStore.getState().updateConfig({ speechRecognitionLanguage: key });
          if (Platform.OS === 'android') {
            const dictationMod = NativeModules.DictationNativeModule as
              | { setLanguage?: (lang: string) => Promise<boolean> }
              | undefined;
            void dictationMod?.setLanguage?.(key).catch(() => false);
          }
        }}
        onClose={() => setActivePicker(null)}
      />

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
  actionText: {
    ...SettingsTypography.actionText,
  },
  container: {
    flex: 1,
  },
  content: {
    padding: DesignTokens.spacing.md,
    paddingBottom: 110,
  },
  statusBanner: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 6,
  },
  bannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  bannerInfo: {
    flex: 1,
  },
  bannerTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  bannerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  segmentedWrapper: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 12,
  },
  divider: {
    height: 1,
    marginVertical: 10,
  },
  bannerBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bottomCol: {
    flex: 1,
  },
  bottomLabel: {
    fontSize: 10,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  bottomValue: {
    fontSize: 12,
    fontWeight: '600',
  },
  segmentedCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    marginBottom: 8,
  },
  segmentedContainer: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    padding: 3,
    gap: 4,
  },
  segmentedButton: {
    flex: 1,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  segmentedButtonActive: {
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentedButtonText: {
    ...SettingsTypography.segmentedText,
  },
  useButton: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
  },
  useButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  automationGuideBox: {
    marginHorizontal: DesignTokens.spacing.md,
    marginBottom: DesignTokens.spacing.md,
    marginTop: DesignTokens.spacing.xs,
    padding: DesignTokens.spacing.sm + 4,
    borderRadius: DesignTokens.borderRadius.md,
    borderWidth: 1,
    gap: DesignTokens.spacing.xs,
  },
  automationGuideTitle: {
    ...SettingsTypography.rowTitle,
    fontSize: 13,
    fontWeight: '700',
  },
  automationGuideText: {
    fontSize: 12,
    lineHeight: 17,
  },
  automationWarningText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
});
