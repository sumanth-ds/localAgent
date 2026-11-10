import React, { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Platform,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme, SettingsTypography, DesignTokens } from '../../../constants/DesignTokens';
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
import { AppIcon, type IconName } from '../../../presentation/components/AppIcon';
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

const OFFLINE_MODELS = [
  {
    id: 'sherpa-zipformer-en-20m-int8',
    name: 'English – Zipformer 20M (INT8)',
    size: '20 MB',
    lang: 'en-US, en-IN',
    hw: 'ARM NEON CPU',
  },
  {
    id: 'sherpa-zipformer-hi-int8',
    name: 'Hindi – Zipformer (INT8)',
    size: '32 MB',
    lang: 'hi-IN',
    hw: 'ARM NEON CPU',
  },
  {
    id: 'sherpa-zipformer-te-int8',
    name: 'Telugu – Zipformer (INT8)',
    size: '34 MB',
    lang: 'te-IN',
    hw: 'ARM NEON CPU',
  },
];

export const SpeechSettingsScreen: React.FC<SpeechSettingsScreenProps> = ({
  onBack,
  onOpenModelManager,
}) => {
  const theme = useTheme();
  const { preferences, setPreferences } = useSpeechPreferencesStore();
  const { audioFeedbackEnabled, setAudioFeedback } = useSettingsStore();

  const [languageSupport, setLanguageSupport] =
    useState<SpeechRecognitionLanguageSupport | null>(null);
  const [downloadStates, setDownloadStates] = useState<
    Record<string, { status: string; progress?: number }>
  >({});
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
    } catch {
      // Ignored
    }
  }, []);

  useEffect(() => {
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
        if (event.status === 'installed') void refreshLanguages();
      }
    );
    return () => {
      appStateSub.remove();
      downloadSub?.remove();
    };
  }, [refreshLanguages]);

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

  const handleSelectModel = (modelId: string) => {
    setPreferences({
      selectedModelId: modelId,
      enginePreference: 'sherpa-onnx',
    });
    showPopup('Active Speech Model Set', `Selected ${modelId} as the primary offline ASR model.`);
  };

  const isSherpa = preferences.enginePreference === 'sherpa-onnx';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Speech & Voice"
        subtitle="Speech-to-text, offline models & voice replies"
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
              <View style={[styles.iconBox, { backgroundColor: '#10B981' }]}>
                <AppIcon name="mic" size={20} color="#FFFFFF" />
              </View>
              <View style={styles.bannerInfo}>
                <Text style={[styles.bannerTitle, { color: theme.textPrimary }]}>
                  {isSherpa ? 'Local Sherpa-ONNX Engine' : 'Android Speech Services'}
                </Text>
                <Text style={[styles.bannerSubtitle, { color: theme.textSecondary }]}>
                  {isSherpa ? '100% On-Device · Strict Air-Gap' : 'System Native Recognizer'}
                </Text>
              </View>
              <View
                style={[
                  styles.verifiedBadge,
                  {
                    backgroundColor: theme.isDark ? 'rgba(16, 185, 129, 0.15)' : '#DCFCE7',
                  },
                ]}
              >
                <Text style={styles.verifiedText}>{isSherpa ? 'Offline' : 'System'}</Text>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.bannerBottom}>
              <View style={styles.bottomCol}>
                <Text style={[styles.bottomLabel, { color: theme.textMuted }]}>Acoustic Model</Text>
                <Text style={[styles.bottomValue, { color: theme.textPrimary }]}>
                  {preferences.selectedModelId ? 'Zipformer INT8' : 'English Zipformer 20M'}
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

        {/* Engine Switcher */}
        <SettingsSection title="Recognition Engine">
          <View
            style={[
              styles.segmentedCard,
              { backgroundColor: theme.surface, borderColor: theme.cardBorder },
            ]}
          >
            <View
              style={[
                styles.segmentedContainer,
                { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
              ]}
            >
              {(
                [
                  { key: 'automatic', label: 'Auto' },
                  { key: 'sherpa-onnx', label: 'Offline Sherpa' },
                  { key: 'android', label: 'Android' },
                ] as const
              ).map((engine) => {
                const isSelected = preferences.enginePreference === engine.key;
                return (
                  <TouchableOpacity
                    key={engine.key}
                    onPress={() => setPreferences({ enginePreference: engine.key })}
                    style={[
                      styles.segmentedButton,
                      isSelected && [
                        styles.segmentedButtonActive,
                        { backgroundColor: theme.accentPrimary },
                      ],
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentedButtonText,
                        { color: isSelected ? theme.primaryActionText : theme.textSecondary },
                        isSelected && { fontWeight: '700' },
                      ]}
                    >
                      {engine.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <SettingsRow
            icon="shield"
            title="Enforce Offline Only"
            description="Prevent all network audio streaming fallback"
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
            const isActive =
              preferences.selectedModelId === model.id ||
              (!preferences.selectedModelId && model.id === 'sherpa-zipformer-en-20m-int8');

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
                      onPress={() => handleSelectModel(model.id)}
                      style={[styles.useButton, { backgroundColor: theme.chipBg }]}
                    >
                      <Text style={[styles.useButtonText, { color: theme.accentPrimary }]}>
                        Use
                      </Text>
                    </TouchableOpacity>
                  ) : undefined
                }
                last={idx === OFFLINE_MODELS.length - 1 && !onOpenModelManager}
              />
            );
          })}
          {onOpenModelManager ? (
            <SettingsRow
              icon="sliders"
              title="Advanced Speech Model Manager"
              description="Manage raw model weights and verify checksums"
              onPress={onOpenModelManager}
              last
            />
          ) : null}
        </SettingsSection>

        {/* Voice Replies & TTS */}
        <SettingsSection title="Voice Output (TTS)">
          <SettingsRow
            icon="volume"
            title="Read Replies Aloud"
            description="Synthesize spoken response using on-device VITS"
            right={
              <Switch
                value={audioFeedbackEnabled}
                onValueChange={setAudioFeedback}
                thumbColor={audioFeedbackEnabled ? theme.accentPrimary : '#666'}
                trackColor={{ false: '#333', true: theme.activeTabBg }}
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
  verifiedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  verifiedText: {
    color: '#10B981',
    fontSize: 11,
    fontWeight: '700',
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
    shadowColor: '#000',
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
});
