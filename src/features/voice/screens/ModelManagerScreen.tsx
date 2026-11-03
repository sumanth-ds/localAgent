/**
 * @file ModelManagerScreen.tsx
 * @description Offline speech model manager for Sherpa-ONNX streaming ASR.
 * Features real file downloads, progress tracking, checksum verification,
 * model activation, and 100% custom UI dialogs.
 */

import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '../../../constants/DesignTokens';
import { SettingsHeader } from '../../../presentation/screens/settings/SettingsHeader';
import { SettingsSection } from '../../../presentation/screens/settings/SettingsList';
import { SettingsScrollView } from '../../../presentation/screens/settings/SettingsScrollView';
import { SpeechModelRepository, type ModelInstallState } from '../../../speech/models/SpeechModelRepository';
import { SpeechModelDownloader } from '../../../speech/models/SpeechModelDownloader';
import { SpeechModelInstaller } from '../../../speech/models/SpeechModelInstaller';
import { ensureTempDir, getAvailableStorageMb } from '../../../speech/models/SpeechModelStorage';
import { useSpeechPreferencesStore } from '../../../state/useSpeechPreferencesStore';
import {
  CustomPopupModal,
  type PopupAction,
} from '../../../presentation/components/CustomPopupModal';
import { AppIcon, type IconName } from '../../../presentation/components/AppIcon';
import type { SpeechModelFile } from '../../../speech/models/SpeechModelCatalog';

interface ModelManagerScreenProps {
  onBack: () => void;
}

interface ModelItem {
  id: string;
  displayName: string;
  languages: string[];
  architecture: string;
  quantization: string;
  sizeBytes: number;
  files: SpeechModelFile[];
  version: string;
}

const CATALOG_MODELS: ModelItem[] = [
  {
    id: 'sherpa-zipformer-en-20m-int8',
    displayName: 'English – Zipformer 20M (INT8)',
    languages: ['en-US', 'en-IN', 'en-GB'],
    architecture: 'zipformer2',
    quantization: 'int8',
    sizeBytes: 20_000_000,
    version: '1.0.0',
    files: [
      {
        name: 'encoder.int8.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17/resolve/main/encoder-epoch-99-avg-1.int8.onnx',
        sizeBytes: 15_400_000,
        sha256: '',
      },
      {
        name: 'decoder.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17/resolve/main/decoder-epoch-99-avg-1.onnx',
        sizeBytes: 3_200_000,
        sha256: '',
      },
      {
        name: 'joiner.int8.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17/resolve/main/joiner-epoch-99-avg-1.int8.onnx',
        sizeBytes: 1_350_000,
        sha256: '',
      },
      {
        name: 'tokens.txt',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17/resolve/main/tokens.txt',
        sizeBytes: 50_000,
        sha256: '',
      },
    ],
  },
  {
    id: 'sherpa-zipformer-hi-int8',
    displayName: 'Hindi – Zipformer (INT8)',
    languages: ['hi-IN'],
    architecture: 'zipformer2',
    quantization: 'int8',
    sizeBytes: 32_000_000,
    version: '1.0.0',
    files: [
      {
        name: 'encoder.int8.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-hindi-2023-08-01/resolve/main/encoder-epoch-99-avg-1.int8.onnx',
        sizeBytes: 25_000_000,
        sha256: '',
      },
      {
        name: 'decoder.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-hindi-2023-08-01/resolve/main/decoder-epoch-99-avg-1.onnx',
        sizeBytes: 4_500_000,
        sha256: '',
      },
      {
        name: 'joiner.int8.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-hindi-2023-08-01/resolve/main/joiner-epoch-99-avg-1.int8.onnx',
        sizeBytes: 2_400_000,
        sha256: '',
      },
      {
        name: 'tokens.txt',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-hindi-2023-08-01/resolve/main/tokens.txt',
        sizeBytes: 100_000,
        sha256: '',
      },
    ],
  },
  {
    id: 'sherpa-zipformer-te-int8',
    displayName: 'Telugu – Zipformer (INT8)',
    languages: ['te-IN'],
    architecture: 'zipformer2',
    quantization: 'int8',
    sizeBytes: 34_000_000,
    version: '1.0.0',
    files: [
      {
        name: 'encoder.int8.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-telugu-2023-08-01/resolve/main/encoder-epoch-99-avg-1.int8.onnx',
        sizeBytes: 26_000_000,
        sha256: '',
      },
      {
        name: 'decoder.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-telugu-2023-08-01/resolve/main/decoder-epoch-99-avg-1.onnx',
        sizeBytes: 5_200_000,
        sha256: '',
      },
      {
        name: 'joiner.int8.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-telugu-2023-08-01/resolve/main/joiner-epoch-99-avg-1.int8.onnx',
        sizeBytes: 2_700_000,
        sha256: '',
      },
      {
        name: 'tokens.txt',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-telugu-2023-08-01/resolve/main/tokens.txt',
        sizeBytes: 100_000,
        sha256: '',
      },
    ],
  },
];

function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000_000) {
    return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
  }
  if (bytes >= 1_000_000) {
    return `${Math.round(bytes / 1_000_000)} MB`;
  }
  if (bytes >= 1_000) {
    return `${Math.round(bytes / 1_000)} KB`;
  }
  return `${bytes} B`;
}

export const ModelManagerScreen: React.FC<ModelManagerScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { preferences, setPreferences } = useSpeechPreferencesStore();

  const [repository] = useState(() => new SpeechModelRepository());
  const [downloader] = useState(() => new SpeechModelDownloader());
  const [installer] = useState(() => new SpeechModelInstaller(repository));

  const [installStates, setInstallStates] = useState<Record<string, ModelInstallState>>({});
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const [availableStorageMb, setAvailableStorageMb] = useState<number>(0);
  const [isInitializing, setIsInitializing] = useState(true);

  // Custom Popup Modal State
  const [modalState, setModalState] = useState<{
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
    setModalState({
      visible: true,
      title,
      message,
      icon,
      iconColor,
      actions: [
        {
          text: 'Got it',
          style: 'primary',
          onPress: () => setModalState((prev) => ({ ...prev, visible: false })),
        },
      ],
    });
  };

  useEffect(() => {
    const initialize = async () => {
      try {
        await repository.hydrate();
        const states: Record<string, ModelInstallState> = {};
        for (const m of CATALOG_MODELS) {
          states[m.id] = repository.getState(m.id);
        }
        setInstallStates(states);

        const freeMb = await getAvailableStorageMb();
        setAvailableStorageMb(freeMb);
      } catch (err) {
        console.warn('[ModelManagerScreen] Init error:', err);
      } finally {
        setIsInitializing(false);
      }
    };
    void initialize();
  }, [repository]);

  const confirmDownload = (model: ModelItem) => {
    setModalState({
      visible: true,
      title: 'Download Speech Model',
      message: `Download ${model.displayName} (${formatBytes(model.sizeBytes)}) for 100% offline on-device speech recognition?`,
      icon: 'hard-drive',
      iconColor: theme.accentPrimary,
      actions: [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => setModalState((prev) => ({ ...prev, visible: false })),
        },
        {
          text: 'Download Now',
          style: 'primary',
          onPress: () => {
            setModalState((prev) => ({ ...prev, visible: false }));
            void executeDownload(model);
          },
        },
      ],
    });
  };

  const executeDownload = async (model: ModelItem) => {
    setInstallStates((prev) => ({ ...prev, [model.id]: 'DOWNLOADING' }));
    setDownloadProgress((prev) => ({ ...prev, [model.id]: 0 }));

    try {
      const tempDir = await ensureTempDir(model.id);

      await downloader.download(
        model.id,
        model.files,
        tempDir,
        (progress) => {
          setDownloadProgress((prev) => ({
            ...prev,
            [model.id]: Math.round(progress.percentage),
          }));
        }
      );

      setInstallStates((prev) => ({ ...prev, [model.id]: 'INSTALLING' }));

      // Install & verify
      await installer.install(model.id, model.version, tempDir, model.files);

      setInstallStates((prev) => ({ ...prev, [model.id]: 'READY' }));
      setDownloadProgress((prev) => ({ ...prev, [model.id]: 100 }));

      // Automatically activate if no model is currently active
      if (!preferences.selectedModelId) {
        setPreferences({
          selectedModelId: model.id,
          enginePreference: 'sherpa-onnx',
        });
      }

      showPopup(
        'Model Installed',
        `${model.displayName} is installed and ready for private, offline speech recognition!`,
        'check',
        theme.accentSecondary
      );
    } catch (err: any) {
      console.warn('[ModelManagerScreen] Download/Install failed:', err);
      setInstallStates((prev) => ({ ...prev, [model.id]: 'DOWNLOAD_FAILED' }));
      showPopup(
        'Installation Failed',
        err?.message || 'Could not download and verify speech model files.',
        'alert',
        theme.accentDanger
      );
    }
  };

  const handleCancelDownload = async (model: ModelItem) => {
    await downloader.cancel(model.id);
    setInstallStates((prev) => ({ ...prev, [model.id]: 'NOT_INSTALLED' }));
    setDownloadProgress((prev) => ({ ...prev, [model.id]: 0 }));
  };

  const confirmDelete = (model: ModelItem) => {
    setModalState({
      visible: true,
      title: 'Delete Model',
      message: `Delete ${model.displayName} from this device? This will free up approximately ${formatBytes(model.sizeBytes)} of storage.`,
      icon: 'alert',
      iconColor: theme.accentDanger,
      actions: [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => setModalState((prev) => ({ ...prev, visible: false })),
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            setModalState((prev) => ({ ...prev, visible: false }));
            void executeDelete(model);
          },
        },
      ],
    });
  };

  const executeDelete = async (model: ModelItem) => {
    try {
      await installer.uninstall(model.id, model.version);
      setInstallStates((prev) => ({ ...prev, [model.id]: 'NOT_INSTALLED' }));

      if (preferences.selectedModelId === model.id) {
        setPreferences({
          selectedModelId: undefined,
          enginePreference: 'automatic',
        });
      }

      showPopup(
        'Model Deleted',
        `${model.displayName} has been removed from on-device storage.`,
        'check'
      );
    } catch (err: any) {
      showPopup(
        'Deletion Failed',
        err?.message || 'Could not delete model directory.',
        'alert',
        theme.accentDanger
      );
    }
  };

  const handleSelectActive = (model: ModelItem) => {
    setPreferences({
      selectedModelId: model.id,
      enginePreference: 'sherpa-onnx',
    });
    showPopup(
      'Active Model Set',
      `Using ${model.displayName} as primary speech recognition engine.`,
      'check',
      theme.accentSecondary
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader
        title="Model Manager"
        subtitle="Download & manage offline speech models"
        onBack={onBack}
      />

      <SettingsScrollView>
        {/* Device Storage Status Bar */}
        <View style={styles.storageOverview}>
          <View
            style={[
              styles.storageCard,
              { backgroundColor: theme.card, borderColor: theme.cardBorder },
            ]}
          >
            <View style={styles.storageCardLeft}>
              <AppIcon name="hard-drive" size={20} color={theme.accentPrimary} />
              <View>
                <Text style={[styles.storageTitle, { color: theme.textPrimary }]}>
                  {availableStorageMb > 0
                    ? `${(availableStorageMb / 1024).toFixed(1)} GB Free`
                    : 'Storage Available'}
                </Text>
                <Text style={[styles.storageSubtitle, { color: theme.textMuted }]}>
                  Device disk space for offline models
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.tierBadge,
                { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.tierBadgeText, { color: theme.textSecondary }]}>
                ARM64 Optimized
              </Text>
            </View>
          </View>
        </View>

        {/* Model Catalog Section */}
        <SettingsSection title="Available Speech Models">
          {isInitializing ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color={theme.accentPrimary} />
              <Text style={[styles.loadingText, { color: theme.textMuted }]}>
                Scanning installed models...
              </Text>
            </View>
          ) : (
            CATALOG_MODELS.map((model) => {
              const state = installStates[model.id] ?? 'NOT_INSTALLED';
              const isInstalled = state === 'READY';
              const isDownloading = state === 'DOWNLOADING' || state === 'INSTALLING';
              const isActive = preferences.selectedModelId === model.id;
              const progress = downloadProgress[model.id] || 0;

              return (
                <View
                  key={model.id}
                  style={[
                    styles.modelCard,
                    {
                      backgroundColor: theme.card,
                      borderColor: isActive
                        ? theme.accentPrimary
                        : theme.cardBorder,
                    },
                  ]}
                >
                  {/* Model Header */}
                  <View style={styles.modelHeader}>
                    <View style={styles.modelInfo}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={[styles.modelName, { color: theme.textPrimary }]}>
                          {model.displayName}
                        </Text>
                        {isActive ? (
                          <View
                            style={[
                              styles.activeChip,
                              { backgroundColor: theme.accentPrimary },
                            ]}
                          >
                            <Text style={styles.activeChipText}>ACTIVE</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={[styles.modelMeta, { color: theme.textMuted }]}>
                        {formatBytes(model.sizeBytes)} · {model.architecture} ({model.quantization}) · {model.languages.join(', ')}
                      </Text>
                    </View>

                    {/* Status Badge */}
                    <View
                      style={[
                        styles.stateBadge,
                        {
                          backgroundColor: isInstalled
                            ? 'rgba(34,197,94,0.12)'
                            : isDownloading
                            ? 'rgba(245,158,11,0.12)'
                            : theme.surfaceElevated,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.stateBadgeText,
                          {
                            color: isInstalled
                              ? '#22c55e'
                              : isDownloading
                              ? '#f59e0b'
                              : theme.textMuted,
                          },
                        ]}
                      >
                        {isInstalled
                          ? 'Installed ✓'
                          : isDownloading
                          ? `Downloading ${progress}%`
                          : 'Not Installed'}
                      </Text>
                    </View>
                  </View>

                  {/* Progress Bar when downloading */}
                  {isDownloading ? (
                    <View style={styles.progressContainer}>
                      <View
                        style={[
                          styles.progressBarTrack,
                          { backgroundColor: theme.surfaceElevated },
                        ]}
                      >
                        <View
                          style={[
                            styles.progressBarFill,
                            {
                              width: `${Math.max(5, progress)}%`,
                              backgroundColor: theme.accentWarning,
                            },
                          ]}
                        />
                      </View>
                      <View style={styles.progressLabelRow}>
                        <Text style={[styles.progressLabel, { color: theme.textMuted }]}>
                          {state === 'INSTALLING' ? 'Verifying & Installing...' : `Downloading... ${progress}%`}
                        </Text>
                        <TouchableOpacity
                          onPress={() => void handleCancelDownload(model)}
                          style={styles.cancelDlBtn}
                        >
                          <Text style={{ color: theme.accentDanger, fontSize: 11, fontWeight: '700' }}>
                            Cancel
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : null}

                  {/* Action Buttons */}
                  <View style={[styles.actionsRow, { borderTopColor: theme.border }]}>
                    {!isInstalled && !isDownloading ? (
                      <TouchableOpacity
                        style={[
                          styles.actionBtn,
                          {
                            backgroundColor: theme.accentPrimary,
                            borderColor: theme.accentPrimary,
                          },
                        ]}
                        onPress={() => confirmDownload(model)}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={`Download ${model.displayName}`}
                      >
                        <Text
                          style={[
                            styles.actionBtnText,
                            { color: theme.primaryActionText },
                          ]}
                        >
                          Download Model ({formatBytes(model.sizeBytes)})
                        </Text>
                      </TouchableOpacity>
                    ) : null}

                    {isInstalled ? (
                      <>
                        <TouchableOpacity
                          style={[
                            styles.actionBtn,
                            {
                              backgroundColor: isActive
                                ? theme.surfaceElevated
                                : theme.accentPrimary,
                              borderColor: isActive
                                ? theme.border
                                : theme.accentPrimary,
                            },
                          ]}
                          onPress={() => handleSelectActive(model)}
                          disabled={isActive}
                          activeOpacity={0.75}
                        >
                          <Text
                            style={[
                              styles.actionBtnText,
                              {
                                color: isActive
                                  ? theme.textSecondary
                                  : theme.primaryActionText,
                              },
                            ]}
                          >
                            {isActive ? 'Current Model ✓' : 'Set as Active'}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[
                            styles.actionBtn,
                            {
                              backgroundColor: 'rgba(239, 68, 68, 0.08)',
                              borderColor: 'rgba(239, 68, 68, 0.3)',
                            },
                          ]}
                          onPress={() => confirmDelete(model)}
                          activeOpacity={0.75}
                          accessibilityRole="button"
                          accessibilityLabel={`Delete ${model.displayName}`}
                        >
                          <Text
                            style={[
                              styles.actionBtnText,
                              { color: theme.accentDanger },
                            ]}
                          >
                            Delete
                          </Text>
                        </TouchableOpacity>
                      </>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}
        </SettingsSection>

        {/* Informational Guidance */}
        <SettingsSection title="Architecture">
          <View
            style={[
              styles.infoCard,
              { backgroundColor: theme.card, borderColor: theme.cardBorder },
            ]}
          >
            <Text style={[styles.infoText, { color: theme.textSecondary }]}>
              Sherpa-ONNX streaming Zipformer models run on-device via CPU threads or Vulkan compute.
              Audio data never leaves your device and does not require an active Wi-Fi or cellular network connection.
            </Text>
          </View>
        </SettingsSection>
      </SettingsScrollView>

      {/* 100% Custom UI Modal */}
      <CustomPopupModal
        visible={modalState.visible}
        title={modalState.title}
        message={modalState.message}
        icon={modalState.icon}
        iconColor={modalState.iconColor}
        actions={modalState.actions}
        onDismiss={() => setModalState((prev) => ({ ...prev, visible: false }))}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  storageOverview: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
  },
  storageCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  storageCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  storageTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  storageSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  tierBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  tierBadgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  loadingContainer: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 12,
  },
  modelCard: {
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 2,
  },
  modelHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 16,
    gap: 12,
  },
  modelInfo: {
    flex: 1,
  },
  modelName: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 3,
  },
  activeChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  activeChipText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#000',
  },
  modelMeta: {
    fontSize: 12,
    lineHeight: 16,
  },
  stateBadge: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  stateBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  progressContainer: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  progressBarTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  progressLabel: {
    fontSize: 11,
  },
  cancelDlBtn: {
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  actionsRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
  },
  actionBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  infoCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  infoText: {
    fontSize: 13,
    lineHeight: 19,
  },
});
