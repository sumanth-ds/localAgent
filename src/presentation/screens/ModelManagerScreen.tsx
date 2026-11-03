import React, { useEffect, useState, useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Platform } from 'react-native';
import { useModelStore } from '../../state/useModelStore';
import { ModelDownloader, type DownloadProgress } from '../../engine/ai/ModelDownloader';
import { DesignTokens, useTheme, Typography } from '../../constants/DesignTokens';
import {
  type ModelInfo,
  isModelSupportedByDevice,
  getRecommendedModelForDevice,
} from '../../constants/ModelCatalog';
import { ScreenHeader } from '../components/ScreenHeader';
import { AppIcon } from '../components/AppIcon';
import { CustomPopupModal, type PopupAction } from '../components/CustomPopupModal';
import {
  HardwareAccelerationDetector,
  type HardwareDetectionResult,
} from '../../engine/ai/HardwareAccelerationDetector';
import { DeviceCapabilityService } from '../../engine/ai/DeviceCapabilityService';

const downloader = new ModelDownloader();

export const ModelManagerScreen: React.FC = () => {
  const theme = useTheme();
  const { models, activeModelId, setActiveModel } = useModelStore();
  const [downloadStates, setDownloadStates] = useState<Record<string, DownloadProgress>>({});
  const [installedModels, setInstalledModels] = useState<Record<string, boolean>>({});
  const [hwInfo, setHwInfo] = useState<HardwareDetectionResult | null>(null);

  const [popupModal, setPopupModal] = useState<{
    visible: boolean;
    title: string;
    message?: string;
    icon?: 'alert' | 'check' | 'info';
    iconColor?: string;
    actions: PopupAction[];
  }>({
    visible: false,
    title: '',
    actions: [],
  });

  const closePopup = () => {
    setPopupModal((prev) => ({ ...prev, visible: false }));
  };

  const hwProfile = DeviceCapabilityService.getHardwareProfile();
  const hasGpu = hwInfo?.availableBackends?.some((b) => b.type === 'GPU' && b.isAvailable) ?? false;
  const hasNpu = hwInfo?.availableBackends?.some((b) => b.type === 'NPU' && b.isAvailable) ?? false;

  const recommended = getRecommendedModelForDevice(
    hwProfile.totalRamMb,
    hasGpu,
    hwProfile.availableRamMb
  );

  useEffect(() => {
    let active = true;
    void Promise.all(
      models.map(async (model) => [model.id, await downloader.isModelInstalled(model.id)] as const)
    ).then((statuses) => {
      if (active) setInstalledModels(Object.fromEntries(statuses));
    }).catch((error) => {
      console.warn('[ModelManagerScreen] Could not inspect installed models:', error);
    });

    HardwareAccelerationDetector.detectCapabilities()
      .then((info) => {
        if (active) setHwInfo(info);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [models]);

  // Filter models: Hide unsupported models, only show models supported by device hardware
  const supportedModels = useMemo(() => {
    return models.filter((model) => {
      if (installedModels[model.id]) return true; // keep installed models accessible
      return isModelSupportedByDevice(model, hwProfile.totalRamMb, hasGpu, hasNpu);
    });
  }, [models, installedModels, hwProfile.totalRamMb, hasGpu, hasNpu]);

  const handleDownload = async (modelId: string) => {
    downloader.setProgressCallback((prog) => {
      setDownloadStates((prev) => ({ ...prev, [prog.modelId]: prog }));
    });

    try {
      await downloader.downloadModel(modelId);
      setInstalledModels((prev) => ({ ...prev, [modelId]: true }));
      setActiveModel(modelId);
      setPopupModal({
        visible: true,
        title: 'Model Ready',
        message: 'The model has been downloaded and verified successfully. It is now active.',
        icon: 'check',
        iconColor: theme.accentSecondary,
        actions: [{ text: 'OK', style: 'primary', onPress: closePopup }],
      });
    } catch (e: any) {
      console.warn('[ModelManagerScreen] Model download failed:', e);
      const errorMsg = e instanceof Error ? e.message : 'Could not download the model.';
      const is404 = errorMsg.includes('404') || errorMsg.includes('Not Found');
      setPopupModal({
        visible: true,
        title: is404 ? 'Download Failed (HTTP 404)' : 'Download Failed',
        message: is404
          ? 'The model file was not found on the download mirror (HTTP 404). Please try a different model or check your network.'
          : errorMsg,
        icon: 'alert',
        iconColor: theme.accentDanger,
        actions: [{ text: 'OK', style: 'primary', onPress: closePopup }],
      });
    }
  };

  const renderHeader = () => (
    <View style={styles.recommendationBanner}>
      <View
        style={[
          styles.recommendationCard,
          { backgroundColor: theme.card, borderColor: theme.cardBorder },
        ]}
      >
        <View style={styles.recHeaderRow}>
          <Text style={[styles.recTag, { color: theme.accentPrimary }]}>
            HARDWARE COMPATIBILITY
          </Text>
          <Text style={[styles.recHwSummary, { color: theme.textMuted }]}>
            {hwProfile.totalRamMb ? `${Math.round(hwProfile.totalRamMb / 1024)} GB RAM` : '4 GB RAM'} · {hasGpu ? 'GPU' : 'CPU SIMD'}
          </Text>
        </View>
        <Text style={[styles.recTitle, { color: theme.textPrimary }]}>
          Recommended: {recommended.model.name}
        </Text>
        <Text style={[styles.recReason, { color: theme.textSecondary }]}>
          {recommended.reason}
        </Text>
      </View>
      <Text style={[styles.sectionHeading, { color: theme.textSecondary }]}>
        Supported Models for this Device ({supportedModels.length})
      </Text>
    </View>
  );

  const renderItem = ({ item }: { item: ModelInfo }) => {
    const isActive = item.id === activeModelId;
    const isInstalled = !!installedModels[item.id];
    const isRecommended = item.id === recommended.model.id;
    const progress = downloadStates[item.id];
    const isDownloading = progress?.status === 'downloading' || progress?.status === 'verifying';
    const verificationPercent =
      progress?.status === 'verifying' &&
      progress.verificationTotalBytes &&
      progress.verificationTotalBytes > 0
        ? Math.min(
            100,
            Math.floor(
              ((progress.verificationBytes ?? 0) / progress.verificationTotalBytes) * 100
            )
          )
        : null;
    const displayedPercent =
      progress?.status === 'verifying' ? verificationPercent ?? 0 : progress?.percentage ?? 0;
    const status = isDownloading
      ? progress.status === 'verifying'
        ? 'VERIFYING'
        : 'DOWNLOADING'
      : isActive && isInstalled
        ? 'ACTIVE'
        : isInstalled
          ? 'INSTALLED'
          : isRecommended
            ? 'RECOMMENDED'
            : 'SUPPORTED';

    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: isActive ? theme.activeTabBg : theme.card,
            borderColor: isActive ? theme.accentPrimary : theme.cardBorder,
          },
        ]}
      >
        <View style={styles.cardTopRow}>
          <View style={[styles.iconContainer, { backgroundColor: theme.activeTabBg }]}>
            <AppIcon name="cpu" size={22} color={theme.accentPrimary} />
          </View>
          <View style={styles.cardHeader}>
            <View style={styles.titleRow}>
              <Text style={[styles.modelName, { color: theme.textPrimary }]}>{item.name}</Text>
              <Text
                style={[
                  styles.badge,
                  {
                    backgroundColor: isActive ? theme.surfaceElevated : theme.activeTabBg,
                    color: theme.accentPrimary,
                  },
                ]}
              >
                {status}
              </Text>
            </View>
            <Text style={[styles.description, { color: theme.textSecondary }]}>{item.description}</Text>
          </View>
        </View>

        <View style={styles.metaRow}>
          <Text style={[styles.meta, { color: theme.textMuted }]}>Params: {item.parameterCount}</Text>
          <Text style={[styles.meta, { color: theme.textMuted }]}>Size: {item.formattedSize}</Text>
          <Text style={[styles.meta, { color: theme.textMuted }]}>RAM: {item.minRamRequirementMb} MB</Text>
        </View>

        {isDownloading && (
          <View style={styles.progressContainer}>
            <View style={styles.progressHeader}>
              <Text style={[styles.progressLabel, { color: theme.accentPrimary }]}>
                {progress.status === 'verifying'
                  ? `Verifying model checksum${verificationPercent !== null ? ` (${verificationPercent}%)` : '…'}`
                  : `Downloading (${progress.percentage}%)`}
              </Text>
              <ActivityIndicator size="small" color={theme.accentPrimary} />
            </View>
            <View style={[styles.progressBar, { backgroundColor: theme.surfaceElevated }]}>
              <View style={[styles.progressFill, { width: `${displayedPercent}%`, backgroundColor: theme.accentPrimary }]} />
            </View>
          </View>
        )}

        {!isActive && isInstalled && !isDownloading && (
          <View style={styles.btnRow}>
            <TouchableOpacity style={[styles.switchBtn, { backgroundColor: theme.accentPrimary }]} onPress={() => setActiveModel(item.id)}>
              <Text style={[styles.switchBtnText, { color: theme.primaryActionText }]}>Set as Active</Text>
            </TouchableOpacity>
          </View>
        )}
        {!isInstalled && !isDownloading && (
          <TouchableOpacity
            style={[styles.downloadBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.cardBorder }]}
            onPress={() => handleDownload(item.id)}
          >
            <Text style={[styles.downloadBtnText, { color: theme.textSecondary }]}>Download model</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader title="AI models" subtitle="Choose a model running on this device" showPrivacyBadge />

      <FlatList
        data={supportedModels}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={renderHeader}
        contentContainerStyle={styles.list}
      />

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
  list: {
    paddingHorizontal: DesignTokens.spacing.lg,
    paddingTop: DesignTokens.spacing.md,
    paddingBottom: 110,
  },
  recommendationBanner: {
    marginBottom: 12,
  },
  recommendationCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  recHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  recTag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  recHwSummary: {
    fontSize: 11,
    fontWeight: '600',
  },
  recTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  recReason: {
    fontSize: 12,
    lineHeight: 17,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
    marginLeft: 2,
  },
  card: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 16,
    marginBottom: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  cardHeader: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  modelName: {
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
    marginRight: 8,
  },
  badge: {
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
  },
  description: {
    fontSize: 13,
    lineHeight: 18,
  },
  metaRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 4,
    marginBottom: 10,
  },
  meta: {
    fontSize: 12,
  },
  progressContainer: {
    marginTop: 4,
    marginBottom: 12,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  progressBar: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  btnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 4,
  },
  switchBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 14,
  },
  switchBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  downloadBtn: {
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  downloadBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
