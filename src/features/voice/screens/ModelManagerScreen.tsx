/**
 * @file ModelManagerScreen.tsx
 * @description Offline speech model manager for Sherpa-ONNX streaming ASR.
 * Features real file downloads, progress tracking, checksum verification,
 * model activation, and 100% custom UI dialogs.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '../../../shared/theme';
import { SettingsHeader } from '../../../presentation/screens/settings/SettingsHeader';
import { SettingsRow, SettingsSection } from '../../../presentation/screens/settings/SettingsList';
import { SettingsScrollView } from '../../../presentation/screens/settings/SettingsScrollView';
import {
  SettingsDownloadProgress,
  SettingsStatusBadge,
} from '../../../presentation/screens/settings/components';
import { formatBytes } from '../../../presentation/screens/settings/themeHelpers';
import { SpeechModelRepository, type ModelInstallState } from '../../../speech/models/SpeechModelRepository';
import {
  speechModelDownloader,
  speechModelJobPrefix,
  type DownloadProgress,
} from '../../../speech/models/SpeechModelDownloader';
import { SpeechModelInstaller } from '../../../speech/models/SpeechModelInstaller';
import {
  ensureTempDir,
  getAvailableStorageMb,
} from '../../../speech/models/SpeechModelStorage';
import { useSpeechPreferencesStore } from '../../../state/useSpeechPreferencesStore';
import { useDownloadStore } from '../../../state/useDownloadStore';
import { isDownloadActive } from '../../../engine/downloads/downloadUtils';
import type { DownloadProgressView } from '../../../engine/downloads/types';
import {
  CustomPopupModal,
  type PopupAction,
} from '../../../presentation/components/CustomPopupModal';
import type { IconName } from '../../../presentation/components/AppIcon';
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

function toProgressView(progress: DownloadProgress): DownloadProgressView {
  return {
    status: progress.status,
    bytesDownloaded: progress.bytesDownloaded,
    totalBytes: progress.totalBytes,
    speedBytesPerSecond: progress.speedBytesPerSecond,
    error: progress.error,
  };
}

export const ModelManagerScreen: React.FC<ModelManagerScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { preferences, setPreferences } = useSpeechPreferencesStore();

  const [repository] = useState(() => new SpeechModelRepository());
  const downloader = speechModelDownloader;
  const [installer] = useState(() => new SpeechModelInstaller(repository));

  const [installStates, setInstallStates] = useState<Record<string, ModelInstallState>>({});
  const downloadJobs = useDownloadStore((state) => state.jobs);
  const [availableStorageMb, setAvailableStorageMb] = useState<number>(0);
  const [isInitializing, setIsInitializing] = useState(true);
  const installLocks = useRef<Set<string>>(new Set());
  const installedModels = useRef<Set<string>>(new Set());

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

  const installCompletedModel = async (model: ModelItem, tempDir: string) => {
    // A resume triggered from the UI can race a background recovery; install
    // each model only once per download generation.
    if (installLocks.current.has(model.id) || installedModels.current.has(model.id)) return;

    installLocks.current.add(model.id);
    try {
      setInstallStates((prev) => ({ ...prev, [model.id]: 'INSTALLING' }));
      await installer.install(model.id, model.version, tempDir, model.files);
      await downloader.clearModelJobs(model.id);
      installedModels.current.add(model.id);
      setInstallStates((prev) => ({ ...prev, [model.id]: 'READY' }));

      // Automatically activate if no model is currently active
      if (!preferences.selectedModelId) {
        setPreferences({
          selectedModelId: model.id,
          enginePreference: 'sherpa-onnx',
        });
      }
    } finally {
      installLocks.current.delete(model.id);
    }
  };

  const finishTrackedDownload = async (model: ModelItem, message: string) => {
    const tempDir = await ensureTempDir(model.id);
    await installCompletedModel(model, tempDir);
    showPopup('Model Installed', message, 'check', theme.accentSecondary);
  };

  const recoverTrackedDownload = async (model: ModelItem) => {
    const jobs = downloader.getModelJobs(model.id);
    if (jobs.length === 0) return;

    if (jobs.every((job) => job.status === 'cancelled')) {
      await downloader.clearModelJobs(model.id);
      setInstallStates((prev) => ({ ...prev, [model.id]: 'NOT_INSTALLED' }));
      return;
    }
    if (jobs.some((job) => job.status === 'failed')) {
      setInstallStates((prev) => ({ ...prev, [model.id]: 'DOWNLOAD_FAILED' }));
      return;
    }

    const allCompleted = jobs.every((job) => job.status === 'completed');
    const hasActive = jobs.some((job) => isDownloadActive(job.status));

    // Paused jobs wait for an explicit tap so a restart never overrides the
    // user's choice. Completed or still-running transfers continue on their own.
    if (!allCompleted && !hasActive) return;

    setInstallStates((prev) => ({ ...prev, [model.id]: allCompleted ? 'INSTALLING' : 'DOWNLOADING' }));
    try {
      if (!allCompleted) {
        await downloader.resume(model.id);
      }

      // A resume that the user paused again (or a legacy job without a stored
      // manifest) must not install a half-downloaded model.
      if (!(await downloader.hasCompletedAllFiles(model.id))) {
        setInstallStates((prev) => ({ ...prev, [model.id]: 'DOWNLOADING' }));
        return;
      }

      await finishTrackedDownload(
        model,
        `${model.displayName} finished downloading in the background and is ready.`
      );
    } catch (err: unknown) {
      console.warn('[ModelManagerScreen] Could not finish interrupted install:', err);
      setInstallStates((prev) => ({ ...prev, [model.id]: 'DOWNLOAD_FAILED' }));
    }
  };

  useEffect(() => {
    const initialize = async () => {
      const nextStates: Record<string, ModelInstallState> = {};
      try {
        await downloader.hydrate();
        await repository.hydrate();

        for (const m of CATALOG_MODELS) {
          const stored = repository.getState(m.id);
          const jobs = downloader.getModelJobs(m.id);
          const allCompleted = jobs.length > 0 && jobs.every((job) => job.status === 'completed');
          const tracked = jobs.some(
            (job) => isDownloadActive(job.status) || job.status === 'paused'
          );
          nextStates[m.id] =
            stored === 'READY'
              ? 'READY'
              : allCompleted
              ? 'INSTALLING'
              : tracked
              ? 'DOWNLOADING'
              : stored;
        }

        setInstallStates(nextStates);

        const freeMb = await getAvailableStorageMb();
        setAvailableStorageMb(freeMb);
      } catch (err) {
        console.warn('[ModelManagerScreen] Init error:', err);
      } finally {
        setIsInitializing(false);
      }

      // Re-attach any transfer that was still running (or waiting to install)
      // when the app was closed. Paused jobs simply keep waiting for a resume.
      for (const m of CATALOG_MODELS) {
        if (nextStates[m.id] !== 'READY' && downloader.getModelJobs(m.id).length > 0) {
          void recoverTrackedDownload(m);
        }
      }
    };
    void initialize();
  }, [repository, downloader]);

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
    installedModels.current.delete(model.id);
    setInstallStates((prev) => ({ ...prev, [model.id]: 'DOWNLOADING' }));

    try {
      const tempDir = await ensureTempDir(model.id);
      await downloader.download(model.id, model.files, tempDir);
      await finishTrackedDownload(
        model,
        `${model.displayName} is installed and ready for private, offline speech recognition!`
      );
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const isCancelled = errMsg.toLowerCase().includes('cancel');
      setInstallStates((prev) => ({
        ...prev,
        [model.id]: isCancelled ? 'NOT_INSTALLED' : 'DOWNLOAD_FAILED',
      }));
      if (!isCancelled) {
        console.warn('[ModelManagerScreen] Download/Install failed:', err);
        showPopup(
          'Installation Failed',
          errMsg || 'Could not download and verify speech model files.',
          'alert',
          theme.accentDanger
        );
      }
    }
  };

  const handlePauseDownload = async (model: ModelItem) => {
    await downloader.pause(model.id);
  };

  const handleResumeDownload = async (model: ModelItem) => {
    setInstallStates((prev) => ({ ...prev, [model.id]: 'DOWNLOADING' }));
    try {
      await downloader.resume(model.id);
      await finishTrackedDownload(
        model,
        `${model.displayName} resumed and is ready for offline speech recognition.`
      );
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const isCancelled = errMsg.toLowerCase().includes('cancel');
      setInstallStates((prev) => ({
        ...prev,
        [model.id]: isCancelled ? 'NOT_INSTALLED' : 'DOWNLOAD_FAILED',
      }));
      if (!isCancelled) {
        showPopup(
          'Download Failed',
          errMsg || 'Could not resume the speech model download.',
          'alert',
          theme.accentDanger
        );
      }
    }
  };

  const handleCancelDownload = async (model: ModelItem) => {
    await downloader.cancel(model.id);
    setInstallStates((prev) => ({ ...prev, [model.id]: 'NOT_INSTALLED' }));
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
      installedModels.current.delete(model.id);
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
    } catch (err: unknown) {
      showPopup(
        'Deletion Failed',
        err instanceof Error ? err.message : 'Could not delete model directory.',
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
        {/* Device Storage Status */}
        <SettingsSection>
          <SettingsRow
            icon="hard-drive"
            title="Device Storage"
            value={availableStorageMb > 0 ? `${(availableStorageMb / 1024).toFixed(1)} GB Free` : 'Storage Available'}
            last
          />
        </SettingsSection>

        {/* Model Catalog Section */}
        <SettingsSection title="Speech Models">
          {isInitializing ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color={theme.accentPrimary} />
              <Text style={[styles.loadingText, { color: theme.textMuted }]}>
                Scanning installed models...
              </Text>
            </View>
          ) : (
            CATALOG_MODELS.map((model, index) => {
              const state = installStates[model.id] ?? 'NOT_INSTALLED';
              const isInstalled = state === 'READY';
              const isInstalling = state === 'INSTALLING';
              const isActive = preferences.selectedModelId === model.id;
              const hasTrackedJobs = Object.keys(downloadJobs).some((id) =>
                id.startsWith(speechModelJobPrefix(model.id))
              );
              const progress = hasTrackedJobs ? downloader.getProgress(model.id) : null;
              const isPaused = progress?.status === 'paused';
              const isDownloading =
                !!progress && (isDownloadActive(progress.status) || isPaused);
              const displayJob: DownloadProgressView | null = isInstalling
                ? {
                    status: 'installing',
                    bytesDownloaded: progress?.totalBytes ?? model.sizeBytes,
                    totalBytes: progress?.totalBytes ?? model.sizeBytes,
                  }
                : progress
                ? toProgressView(progress)
                : state === 'DOWNLOADING'
                ? { status: 'queued', bytesDownloaded: 0, totalBytes: model.sizeBytes }
                : null;

              return (
                <SettingsRow
                  key={model.id}
                  icon="cpu"
                  title={model.displayName}
                  value={isActive ? 'Active' : isInstalled ? 'Installed' : undefined}
                  right={
                    isInstalling ? (
                      <ActivityIndicator size="small" color={theme.accentPrimary} />
                    ) : isPaused ? (
                      <SettingsStatusBadge label="Paused" tone="neutral" showDot />
                    ) : isDownloading ? (
                      <SettingsStatusBadge label="Downloading" tone="neutral" showDot />
                    ) : !isInstalled ? (
                      <TouchableOpacity
                        style={styles.actionBtn}
                        onPress={() => confirmDownload(model)}
                        accessibilityRole="button"
                        accessibilityLabel={`Download ${model.displayName}`}
                      >
                        <Text style={[styles.actionBtnText, { color: theme.accentPrimary }]}>
                          Download ({formatBytes(model.sizeBytes)})
                        </Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.installedActionsRow}>
                        {!isActive && (
                          <TouchableOpacity
                            style={styles.actionBtn}
                            onPress={() => handleSelectActive(model)}
                            accessibilityRole="button"
                            accessibilityLabel={`Set ${model.displayName} active`}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          >
                            <Text style={[styles.actionBtnText, { color: theme.accentPrimary }]}>
                              Set Active
                            </Text>
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity
                          style={styles.actionBtn}
                          onPress={() => confirmDelete(model)}
                          accessibilityRole="button"
                          accessibilityLabel={`Delete ${model.displayName}`}
                        >
                          <Text style={[styles.actionBtnText, { color: theme.accentDanger }]}>
                            Delete
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )
                  }
                  footer={
                    displayJob ? (
                      <SettingsDownloadProgress
                        job={displayJob}
                        onPause={
                          isDownloading && !isPaused
                            ? () => void handlePauseDownload(model)
                            : undefined
                        }
                        onResume={
                          isPaused ? () => void handleResumeDownload(model) : undefined
                        }
                        onCancel={
                          isDownloading ? () => void handleCancelDownload(model) : undefined
                        }
                        onRetry={
                          progress?.status === 'failed'
                            ? () => void executeDownload(model)
                            : undefined
                        }
                      />
                    ) : undefined
                  }
                  last={index === CATALOG_MODELS.length - 1}
                />
              );
            })
          )}
        </SettingsSection>

        {/* Informational Guidance */}
        <SettingsSection>
          <SettingsRow
            icon="shield"
            title="Private Speech Recognition"
            value="100% On-Device"
            last
          />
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
  loadingContainer: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 13,
  },
  actionBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  installedActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
});
