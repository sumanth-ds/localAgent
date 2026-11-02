import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { AppIcon } from '../../components/AppIcon';
import { useTheme } from '../../../constants/DesignTokens';
import { CustomPopupModal, type PopupAction } from '../../components/CustomPopupModal';
import { restartApp } from '../../../utils/AppRestartService';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';
import { RuntimeFactory } from '../../../engine/ai/RuntimeFactory';
import { TouchableOpacity } from 'react-native';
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

interface BackendDownloadScreenProps {
  onBack: () => void;
}

interface PopupModalConfig {
  visible: boolean;
  title: string;
  message?: string;
  icon?: 'alert' | 'check' | 'trash' | 'info' | 'zap';
  iconColor?: string;
  actions: PopupAction[];
}

export const BackendDownloadScreen: React.FC<BackendDownloadScreenProps> = ({ onBack }) => {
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

  // Popup Modal using the existing card module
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
      .catch(() => {});
  }, []);

  const initializeBackends = async () => {
    try {
      setLoading(true);
      await BackendDownloadManager.initialize();
      const installed = await BackendDownloadManager.getInstalledBackends();
      setInstalledBackends(Array.isArray(installed) ? installed : ['CPU']);

      // Get sizes
      const sizes: Record<BackendType, number> = { CPU: 0, GPU: 0, NPU: 0 };
      for (const type of ['GPU', 'NPU'] as BackendType[]) {
        const size = await BackendDownloadManager.getBackendSize(type);
        sizes[type] = typeof size === 'number' ? size : 0;
      }
      setBackendSizes(sizes);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to initialize backend manager';
      console.error('[BackendDownloadScreen] Initialization error:', errorMsg);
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

        // Trigger mobile notification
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

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return 'Not installed';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <SettingsHeader title="Hardware Backends" subtitle="Download GPU/NPU acceleration" onBack={onBack} />
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={theme.accentPrimary} />
          <Text style={[styles.loadingText, { color: theme.textSecondary }]}>Loading backends...</Text>
        </View>
      </View>
    );
  }

  const hasGpu = hwInfo?.availableBackends?.some((b) => b.type === 'GPU' && b.isAvailable) ?? true;
  const hasNpu = hwInfo?.availableBackends?.some((b) => b.type === 'NPU' && b.isAvailable) ?? false;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <SettingsHeader title="Hardware Backends" subtitle="Download GPU/NPU acceleration" onBack={onBack} />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Acceleration Mode */}
        <SettingsSection title="Acceleration Mode">
          <View style={[styles.accelCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
            <View style={styles.accelHeader}>
              <View style={[styles.accelIconBox, { backgroundColor: `${theme.accentPrimary}15` }]}>
                <AppIcon name="zap" size={20} color={theme.accentPrimary} />
              </View>
              <View style={styles.accelHeaderInfo}>
                <Text style={[styles.accelTitle, { color: theme.textPrimary }]}>Inference Engine</Text>
                <Text style={[styles.accelActiveSubtitle, { color: theme.textSecondary }]}>
                  Active: <Text style={{ color: theme.accentPrimary, fontWeight: '700' }}>{backendName}</Text>
                </Text>
              </View>
            </View>

            {/* Segmented Selector */}
            <View style={[styles.segmentedContainer, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}>
              {(['AUTO', 'GPU', 'NPU', 'CPU'] as const).map((pref) => {
                const isSelected = userPreference === pref;
                return (
                  <TouchableOpacity
                    key={pref}
                    onPress={() => {
                      setUserPreference(pref);
                      void RuntimeFactory.getRuntime().unload?.().catch(() => {});
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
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
                      {pref === 'AUTO' ? 'Auto' : pref}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </SettingsSection>

        {/* CPU Backend - Always Available */}
        <SettingsSection title="Installed Backends">
          <SettingsRow
            icon="cpu"
            title="CPU Backend (Included)"
            description="ARM NEON vector instructions · Compatible with all devices"
            value="Built-in"
            last
          />
        </SettingsSection>

        {/* GPU Backend */}
        <SettingsSection title="GPU Acceleration (Vulkan Compute)">
          <SettingsRow
            icon="zap"
            title="Adreno / Mali / PowerVR"
            description={
              hasGpu
                ? 'GPU offload for 2-5x faster inference · Compatible with device'
                : "Limited or uncertain GPU support on this device's chipset"
            }
            value={installedBackends.includes('GPU') ? `${formatBytes(backendSizes.GPU)}` : hasGpu ? 'Compatible' : 'Not supported'}
            right={
              downloading === 'GPU' ? (
                <ActivityIndicator size="small" color={theme.accentPrimary} />
              ) : installedBackends.includes('GPU') ? (
                <Text style={[styles.installed, { color: theme.accentSecondary }]}>✓ Installed</Text>
              ) : (
                <Text style={[styles.available, { color: theme.textMuted }]}>⬇ ~25 MB</Text>
              )
            }
          />
          {downloading === 'GPU' && progress && (
            <View style={styles.progressSection}>
              <View style={[styles.progressBar, { backgroundColor: theme.isDark ? '#374151' : '#E5E7EB' }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(progress.progress, 100)}%`,
                      backgroundColor: theme.accentPrimary,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.progressText, { color: theme.textSecondary }]}>
                {progress.status} · {progress.progress}%
              </Text>
            </View>
          )}
          <View style={styles.buttonRow}>
            <SettingsRow
              title={installedBackends.includes('GPU') && downloading !== 'GPU' ? 'Remove' : 'Download'}
              onPress={() => {
                if (installedBackends.includes('GPU') && downloading !== 'GPU') {
                  handleRemove('GPU');
                } else if (downloading !== 'GPU') {
                  handleDownload('GPU');
                }
              }}
              last
            />
          </View>
        </SettingsSection>

        {/* NPU Backend */}
        <SettingsSection title="NPU Acceleration (Hexagon HTP)">
          <SettingsRow
            icon="zap"
            title="Qualcomm Snapdragon"
            description="Hexagon NPU for 5-10x faster inference"
            value={installedBackends.includes('NPU') ? `${formatBytes(backendSizes.NPU)}` : 'Available'}
            right={
              downloading === 'NPU' ? (
                <ActivityIndicator size="small" color={theme.accentPrimary} />
              ) : installedBackends.includes('NPU') ? (
                <Text style={[styles.installed, { color: theme.accentSecondary }]}>✓ Installed</Text>
              ) : (
                <Text style={[styles.available, { color: theme.textMuted }]}>⬇ ~30 MB</Text>
              )
            }
          />
          {downloading === 'NPU' && progress && (
            <View style={styles.progressSection}>
              <View style={[styles.progressBar, { backgroundColor: theme.isDark ? '#374151' : '#E5E7EB' }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(progress.progress, 100)}%`,
                      backgroundColor: theme.accentPrimary,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.progressText, { color: theme.textSecondary }]}>
                {progress.status} · {progress.progress}%
              </Text>
            </View>
          )}
          <View style={styles.buttonRow}>
            <SettingsRow
              title={installedBackends.includes('NPU') && downloading !== 'NPU' ? 'Remove' : 'Download'}
              onPress={() => {
                if (installedBackends.includes('NPU') && downloading !== 'NPU') {
                  handleRemove('NPU');
                } else if (downloading !== 'NPU') {
                  handleDownload('NPU');
                }
              }}
              last
            />
          </View>
        </SettingsSection>

        {/* Info */}
        <SettingsSection title="After Download">
          <Text style={[styles.infoText, { color: theme.textSecondary }]}>
            • Backends become available automatically{'\n'}
            • Restart the app to load new backends{'\n'}
            • Check "Active acceleration" in AI Model settings{'\n'}
            • GPU/NPU will be used automatically
          </Text>
        </SettingsSection>
      </ScrollView>

      {/* Existing Card Module: Custom Popup Modal */}
      <CustomPopupModal
        visible={popupModal.visible}
        title={popupModal.title}
        message={popupModal.message}
        icon={popupModal.icon as any}
        iconColor={popupModal.iconColor}
        actions={popupModal.actions}
        onDismiss={closePopup}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingBottom: 40,
  },
  inlineChoices: {
    flexDirection: 'row',
    gap: 6,
  },
  choiceBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  accelCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 4,
  },
  accelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  accelIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  accelHeaderInfo: {
    flex: 1,
  },
  accelTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  accelActiveSubtitle: {
    fontSize: 12,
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
    fontSize: 12,
    fontWeight: '600',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
  },
  installed: {
    fontSize: 13,
    fontWeight: '600',
  },
  available: {
    fontSize: 13,
  },
  progressSection: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  progressBar: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 6,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressText: {
    fontSize: 12,
  },
  buttonRow: {
    marginTop: 8,
  },
  infoText: {
    fontSize: 13,
    lineHeight: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
