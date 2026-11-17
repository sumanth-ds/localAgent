import { useState, useEffect } from 'react';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';
import { RuntimeFactory } from '../../../engine/ai/RuntimeFactory';
import { restartApp } from '../../../utils/AppRestartService';
import { sendDownloadCompleteNotification } from '../../../utils/DownloadNotificationService';
import {
  HardwareAccelerationDetector,
  type HardwareDetectionResult,
} from '../../../engine/ai/HardwareAccelerationDetector';
import {
  BackendDownloadManager,
  type BackendType,
  type BackendDownloadProgress,
} from '../../../engine/ai/BackendDownloadManager';
import { useTheme } from '../../../shared/theme';
import { Logger } from '../../../engine/diagnostics/Logger';
import type { PopupAction } from '../../../shared/ui';

export interface PopupModalConfig {
  visible: boolean;
  title: string;
  message?: string;
  icon?: 'alert' | 'check' | 'trash' | 'info' | 'zap';
  iconColor?: string;
  actions: PopupAction[];
}

export function useHardwareBackends() {
  const theme = useTheme();
  const { userPreference, setUserPreference, activeBackend, backendName } = useInferenceTelemetryStore();
  const [installedBackends, setInstalledBackends] = useState<BackendType[]>(['CPU']);
  const [downloading, setDownloading] = useState<BackendType | null>(null);
  const [progress, setProgress] = useState<BackendDownloadProgress | null>(null);
  const [backendSizes, setBackendSizes] = useState<Record<BackendType, number>>({
    CPU: 0,
    GPU: 0,
    NPU: 0,
  });
  const [loading, setLoading] = useState(true);
  const [hwInfo, setHwInfo] = useState<HardwareDetectionResult | null>(null);

  const [popupModal, setPopupModal] = useState<PopupModalConfig>({
    visible: false,
    title: '',
    actions: [],
  });

  const closePopup = () => {
    setPopupModal((prev) => ({ ...prev, visible: false }));
  };

  useEffect(() => {
    initializeBackends();
    HardwareAccelerationDetector.detectCapabilities()
      .then(setHwInfo)
      .catch((err: unknown) => {
        Logger.debug('useHardwareBackends', 'detectCapabilities threw', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }, []);

  const initializeBackends = async () => {
    try {
      setLoading(true);
      await BackendDownloadManager.initialize();
      const installed = await BackendDownloadManager.getInstalledBackends();
      setInstalledBackends(Array.isArray(installed) ? installed : ['CPU']);

      const sizes: Record<BackendType, number> = { CPU: 0, GPU: 0, NPU: 0 };
      for (const type of ['GPU', 'NPU'] as BackendType[]) {
        const size = await BackendDownloadManager.getBackendSize(type);
        sizes[type] = typeof size === 'number' ? size : 0;
      }
      setBackendSizes(sizes);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to initialize backend manager';
      console.error('[useHardwareBackends] Initialization error:', errorMsg);
      setPopupModal({
        visible: true,
        title: 'Backend Manager Notice',
        message: errorMsg,
        icon: 'alert',
        iconColor: theme.accentDanger,
        actions: [
          {
            text: 'OK',
            style: 'primary',
            onPress: closePopup,
          },
        ],
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async (backendType: BackendType) => {
    try {
      setDownloading(backendType);
      setProgress(null);

      let lastErrorMessage = '';
      const success = await BackendDownloadManager.downloadBackend(
        backendType,
        (prog) => {
          if (prog && typeof prog.progress === 'number') {
            setProgress(prog);
          }
          if (prog?.error) {
            lastErrorMessage = prog.error;
          }
        }
      );

      if (success) {
        setInstalledBackends((prev) =>
          prev.includes(backendType) ? prev : [...prev, backendType]
        );
        const size = await BackendDownloadManager.getBackendSize(backendType);
        setBackendSizes((prev) => ({ ...prev, [backendType]: size }));

        void sendDownloadCompleteNotification(
          'Backend Downloaded',
          `${backendType} acceleration backend downloaded successfully. Restart to apply.`
        );

        setPopupModal({
          visible: true,
          title: 'Download Complete',
          message: `${backendType} hardware backend installed successfully. Click Restart Now to activate hardware acceleration.`,
          icon: 'check',
          iconColor: theme.accentSecondary,
          actions: [
            {
              text: 'OK',
              style: 'primary',
              onPress: async () => {
                closePopup();
                await restartApp();
              },
            },
            {
              text: 'Later',
              style: 'cancel',
              onPress: closePopup,
            },
          ],
        });
      } else {
        const errorMsg = lastErrorMessage || 'Download could not be completed.';
        const is404 = errorMsg.includes('404') || errorMsg.includes('Not Found');
        setPopupModal({
          visible: true,
          title: is404 ? 'Download Failed (HTTP 404)' : 'Download Failed',
          message: is404
            ? `The ${backendType} backend release package was not found on the server (HTTP 404).\n\nThe binary release has not been published yet. CPU inference remains active.`
            : errorMsg,
          icon: 'alert',
          iconColor: theme.accentDanger,
          actions: [
            {
              text: 'OK',
              style: 'primary',
              onPress: closePopup,
            },
          ],
        });
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Download failed';
      const is404 = errorMsg.includes('404') || errorMsg.includes('Not Found');
      setPopupModal({
        visible: true,
        title: is404 ? 'Download Failed (HTTP 404)' : 'Download Error',
        message: is404
          ? `The ${backendType} backend package was not found on the remote server (HTTP 404).`
          : errorMsg,
        icon: 'alert',
        iconColor: theme.accentDanger,
        actions: [
          {
            text: 'OK',
            style: 'primary',
            onPress: closePopup,
          },
        ],
      });
    } finally {
      setDownloading(null);
    }
  };

  const handleRemove = (backendType: BackendType) => {
    if (backendType === 'CPU') {
      setPopupModal({
        visible: true,
        title: 'Cannot Remove',
        message: 'CPU backend is built-in and cannot be removed.',
        icon: 'info',
        iconColor: theme.accentPrimary,
        actions: [
          {
            text: 'OK',
            style: 'primary',
            onPress: closePopup,
          },
        ],
      });
      return;
    }

    setPopupModal({
      visible: true,
      title: `Remove ${backendType} Backend?`,
      message: `This will delete the ${backendType} backend (~${
        backendType === 'GPU' ? '25' : '30'
      } MB) from this device. You can download it again later.`,
      icon: 'trash',
      iconColor: theme.accentDanger,
      actions: [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: closePopup,
        },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            closePopup();
            try {
              const success = await BackendDownloadManager.removeBackend(backendType);
              if (success) {
                setInstalledBackends((prev) => prev.filter((b) => b !== backendType));
                setBackendSizes((prev) => ({
                  ...prev,
                  [backendType]: 0,
                }));
              }
            } catch (err) {
              const errorMsg = err instanceof Error ? err.message : 'Failed to remove backend';
              setPopupModal({
                visible: true,
                title: 'Removal Error',
                message: errorMsg,
                icon: 'alert',
                iconColor: theme.accentDanger,
                actions: [
                  {
                    text: 'OK',
                    style: 'primary',
                    onPress: closePopup,
                  },
                ],
              });
            }
          },
        },
      ],
    });
  };

  const handlePreferenceChange = (pref: 'AUTO' | 'GPU' | 'NPU' | 'CPU') => {
    setUserPreference(pref);
    void RuntimeFactory.getRuntime().unload?.().catch((err: unknown) => {
      Logger.debug('useHardwareBackends', 'Runtime unload failed on preference change', {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  };

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return 'Not installed';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  };

  const hasGpu = hwInfo?.availableBackends?.some((b) => b.type === 'GPU' && b.isAvailable) ?? true;
  const hasNpu = hwInfo?.availableBackends?.some((b) => b.type === 'NPU' && b.isAvailable) ?? false;

  return {
    theme,
    userPreference,
    activeBackend,
    backendName,
    installedBackends,
    downloading,
    progress,
    backendSizes,
    loading,
    hwInfo,
    hasGpu,
    hasNpu,
    popupModal,
    closePopup,
    handleDownload,
    handleRemove,
    handlePreferenceChange,
    formatBytes,
  };
}
