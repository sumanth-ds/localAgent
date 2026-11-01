import { RuntimeFactory } from '../../../engine/ai/RuntimeFactory';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Platform, TouchableOpacity, Linking } from 'react-native';
import { SettingsScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { AppIcon } from '../../components/AppIcon';
import { CustomPopupModal } from '../../components/CustomPopupModal';
import { useModelStore } from '../../../state/useModelStore';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme } from '../../../constants/DesignTokens';
import {
  AvailableModels,
  getRecommendedModelForDevice,
  isModelSupportedByDevice,
  type ModelInfo,
  type BackendSuitability,
} from '../../../constants/ModelCatalog';
import {
  ModelDownloader,
  MODEL_STORAGE_LIMIT,
  PRIMARY_MODEL_ID,
  type DownloadProgress,
} from '../../../engine/ai/ModelDownloader';
import {
  HardwareAccelerationDetector,
  type HardwareDetectionResult,
} from '../../../engine/ai/HardwareAccelerationDetector';
import { getGpuAvailabilityStatus } from '../../../engine/ai/GpuAvailabilityStatus';
import { DeviceCapabilityService } from '../../../engine/ai/DeviceCapabilityService';

interface LLMModelSettingsScreenProps {
  onBack: () => void;
}

type ModelFilter = 'ALL' | 'RECOMMENDED' | 'GPU' | 'CPU' | 'NPU';

const FILTER_INFO: Record<ModelFilter, { title: string; subtitle: string }> = {
  ALL: {
    title: 'All models',
    subtitle: 'Browse all on-device mobile models',
  },
  RECOMMENDED: {
    title: 'Recommended models',
    subtitle: 'Optimal models for your device hardware',
  },
  GPU: {
    title: 'GPU acceleration',
    subtitle: 'Adreno / Mali GPU layer offload',
  },
  CPU: {
    title: 'CPU low power',
    subtitle: 'Lightweight models with low battery consumption',
  },
  NPU: {
    title: 'NPU / Hexagon',
    subtitle: 'Quantized INT8 models for neural processing',
  },
};

const modelDownloader = new ModelDownloader();

export const LLMModelSettingsScreen: React.FC<LLMModelSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { activeModelId, setActiveModel, isModelLoaded, setModelLoaded } = useModelStore();
  const {
    loadModel,
    unloadModel,
    modelStatus,
    lastInferenceLatencyMs,
    lastError,
    recoverySuggestion,
    healthCheckResponse,
    healthCheckPassed,
    healthCheckBackend,
    healthCheckLatencyMs,
    healthCheckTimeToFirstTokenMs,
    healthCheckTokensPerSecond,
    isHealthChecking,
    runHealthCheck,
  } = useLLMHealthStore();

  const { activeBackend, backendName, userPreference, setUserPreference } = useInferenceTelemetryStore();
  const generationConfig = useSettingsStore((state) => state.config);
  const updateConfig = useSettingsStore((state) => state.updateConfig);
  const batterySaverThrottling = useSettingsStore((state) => state.batterySaverThrottling);

  const [selectedFilter, setSelectedFilter] = useState<ModelFilter | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [installedModels, setInstalledModels] = useState<Record<string, boolean>>({});
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [hwInfo, setHwInfo] = useState<HardwareDetectionResult | null>(null);
  const [deleteConfirmModel, setDeleteConfirmModel] = useState<ModelInfo | null>(null);
  const [replaceTargetModel, setReplaceTargetModel] = useState<{ target: ModelInfo; installed: ModelInfo[] } | null>(null);

  const hwProfile = DeviceCapabilityService.getHardwareProfile();
  const hasGpuBackend = hwInfo?.availableBackends?.some((b) => b.type === 'GPU' && b.isAvailable) ?? false;
  const hasNpuBackend = hwInfo?.availableBackends?.some((b) => b.type === 'NPU' && b.isAvailable) ?? false;
  const recommended = getRecommendedModelForDevice(
    hwProfile.totalRamMb,
    hasGpuBackend,
    hwProfile.availableRamMb
  );

  const activeModel =
    AvailableModels.find((item) => item.id === activeModelId) || AvailableModels[0];
  const modelInstalled = !!installedModels[activeModel.id];

  const refreshModels = useCallback(async () => {
    const statuses = await Promise.all(
      AvailableModels.map(
        async (model) => [model.id, await modelDownloader.isModelInstalled(model.id)] as const
      )
    );
    setInstalledModels(Object.fromEntries(statuses));
  }, []);

  useEffect(() => {
    void refreshModels();
    HardwareAccelerationDetector.detectCapabilities().then(setHwInfo).catch(() => {});
  }, [refreshModels]);

  // Only show models supported by this device hardware; hide unsupported NPU/GPU/high-RAM models
  const supportedModels = AvailableModels.filter((model) => {
    if (installedModels[model.id]) return true;
    return isModelSupportedByDevice(model, hwProfile.totalRamMb, hasGpuBackend, hasNpuBackend);
  });

  const countAll = supportedModels.length;
  const countRecommended = supportedModels.filter((m) => m.isRecommended).length;
  const countGpu = supportedModels.filter(
    (m) => m.preferredHardware === 'GPU' || m.preferredHardware === 'BALANCED'
  ).length;
  const countCpu = supportedModels.filter((m) => m.preferredHardware === 'CPU').length;
  const countNpu = supportedModels.filter((m) => m.preferredHardware === 'NPU').length;
  const installedCount = Object.values(installedModels).filter(Boolean).length;

  // Filter models according to selected category
  const filteredModels = supportedModels.filter((model) => {
    if (selectedFilter === 'RECOMMENDED') return model.isRecommended;
    if (selectedFilter === 'GPU') return model.preferredHardware === 'GPU' || model.preferredHardware === 'BALANCED';
    if (selectedFilter === 'CPU') return model.preferredHardware === 'CPU';
    if (selectedFilter === 'NPU') return model.preferredHardware === 'NPU';
    return true; // ALL
  });

  const startDownload = async (model: ModelInfo): Promise<boolean> => {
    setActionLoading(true);
    setDownloadError(null);
    let downloaded = false;
    try {
      modelDownloader.setProgressCallback((p) => {
        setDownloadProgress(p);
      });
      const ok = await modelDownloader.downloadModel(model.id);
      if (ok) {
        downloaded = true;
        setInstalledModels((prev) => ({ ...prev, [model.id]: true }));
        setDownloadProgress(null);
        if (model.id === activeModelId) {
          const loaded = await loadModel(model.name, model.id);
          setModelLoaded(loaded);
        }
      }
    } catch (err: any) {
      if (!err?.message?.toLowerCase().includes('cancel')) {
        setDownloadError(err?.message || 'Download failed.');
      }
    } finally {
      setActionLoading(false);
    }
    return downloaded;
  };

  // Enforce Max 2 downloaded models constraint
  const handleDownloadWithLimit = async (model: ModelInfo) => {
    const installedIds = Object.keys(installedModels).filter((id) => installedModels[id]);
    if (installedIds.length >= MODEL_STORAGE_LIMIT && !installedModels[model.id]) {
      const model1 = AvailableModels.find((m) => m.id === installedIds[0]);
      const model2 = AvailableModels.find((m) => m.id === installedIds[1]);
      const installed = [model1, model2].filter(Boolean) as ModelInfo[];
      setReplaceTargetModel({ target: model, installed });
      return;
    }

    await startDownload(model);
  };

  const confirmReplaceAndDownload = async (modelToRemove: ModelInfo, modelToDownload: ModelInfo) => {
    setReplaceTargetModel(null);
    try {
      if (isModelLoaded && activeModelId === modelToRemove.id) {
        await unloadModel();
        setModelLoaded(false);
      }
      await modelDownloader.deleteModel(modelToRemove.id);
      setInstalledModels((prev) => ({ ...prev, [modelToRemove.id]: false }));
      const wasActiveModel = activeModelId === modelToRemove.id;
      const downloaded = await startDownload(modelToDownload);
      if (wasActiveModel && downloaded) {
        setActiveModel(modelToDownload.id);
        const loaded = await loadModel(modelToDownload.name, modelToDownload.id);
        setModelLoaded(loaded);
      }
    } catch (err: any) {
      setDownloadError(err?.message || 'Could not replace model.');
    }
  };

  const handleCancelDownload = async (modelId: string) => {
    try {
      await modelDownloader.cancelDownload(modelId);
      setDownloadProgress(null);
    } catch (err) {
      console.warn('[LLMModelSettingsScreen] Could not cancel model download:', err);
      setDownloadError(err instanceof Error ? err.message : 'Could not cancel model download.');
    }
  };

  const handleSelectPrimary = async (model: ModelInfo) => {
    if (model.id === activeModelId && isModelLoaded) return;
    setActionLoading(true);
    setDownloadError(null);
    try {
      if (isModelLoaded) {
        await unloadModel();
        setModelLoaded(false);
      }
      setActiveModel(model.id);
      const isInstalled = !!installedModels[model.id];
      if (isInstalled) {
        const loaded = await loadModel(model.name, model.id);
        setModelLoaded(loaded);
      }
    } catch (err: any) {
      setDownloadError(err?.message || 'Could not switch model.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleLoadActive = async () => {
    setActionLoading(true);
    setDownloadError(null);
    try {
      if (isModelLoaded) {
        await unloadModel();
        setModelLoaded(false);
      } else {
        if (!modelInstalled) {
          await handleDownloadWithLimit(activeModel);
        } else {
          const loaded = await loadModel(activeModel.name, activeModel.id);
          setModelLoaded(loaded);
        }
      }
    } catch (err: any) {
      setDownloadError(err?.message || 'Action failed.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = (model: ModelInfo) => {
    setDeleteConfirmModel(model);
  };

  const confirmDeleteModel = async () => {
    if (!deleteConfirmModel) return;
    const model = deleteConfirmModel;
    setDeleteConfirmModel(null);
    try {
      if (isModelLoaded && activeModelId === model.id) {
        await unloadModel();
        setModelLoaded(false);
      }
      await modelDownloader.deleteModel(model.id);
      setInstalledModels((prev) => ({ ...prev, [model.id]: false }));
      if (activeModel.id === model.id) {
        setActiveModel(PRIMARY_MODEL_ID);
      }
    } catch (err: any) {
      setDownloadError(err?.message || 'Could not remove model.');
    }
  };

  const renderModals = () => (
    <>
      {/* Delete Confirmation Modal */}
      <CustomPopupModal
        visible={!!deleteConfirmModel}
        title="Remove model file?"
        message={
          deleteConfirmModel
            ? `Delete ${deleteConfirmModel.name} (${deleteConfirmModel.formattedSize}) from this device? You can download it again later.`
            : ''
        }
        icon="trash"
        iconColor={theme.accentDanger}
        onDismiss={() => setDeleteConfirmModel(null)}
        actions={[
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => setDeleteConfirmModel(null),
          },
          {
            text: 'Remove',
            style: 'destructive',
            onPress: confirmDeleteModel,
          },
        ]}
      />

      {/* Storage Limit Replacement Modal */}
      <CustomPopupModal
        visible={!!replaceTargetModel}
        title={`Storage limit (max ${MODEL_STORAGE_LIMIT} models)`}
        message={
          replaceTargetModel
            ? `To preserve device storage, a maximum of 2 models can be kept offline. Select which model to remove before downloading ${replaceTargetModel.target.name}:`
            : ''
        }
        icon="alert"
        iconColor={theme.accentWarning}
        onDismiss={() => setReplaceTargetModel(null)}
        actions={[
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => setReplaceTargetModel(null),
          },
        ]}
      >
        {replaceTargetModel?.installed.map((installedModel) => (
          <TouchableOpacity
            key={installedModel.id}
            style={[
              styles.replaceChoiceCard,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
            ]}
            onPress={() =>
              confirmReplaceAndDownload(installedModel, replaceTargetModel.target)
            }
            activeOpacity={0.7}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.replaceChoiceTitle, { color: theme.textPrimary }]}>
                {installedModel.name}
              </Text>
              <Text style={[styles.replaceChoiceMeta, { color: theme.textMuted }]}>
                {installedModel.formattedSize} · {installedModel.hardwareTag}
              </Text>
            </View>
            <Text style={[styles.replaceChoiceBtn, { color: theme.accentDanger }]}>
              Replace
            </Text>
          </TouchableOpacity>
        ))}
      </CustomPopupModal>
    </>
  );

  // ── DETAIL / INFO VIEW FOR A SELECTED MODEL ────────────────────────────
  if (selectedModelId) {
    const inspectedModel = AvailableModels.find((m) => m.id === selectedModelId) || activeModel;
    const isInspectedInstalled = !!installedModels[inspectedModel.id];
    const isInspectedCurrent = inspectedModel.id === activeModelId;
    const gpuStatus = getGpuAvailabilityStatus(hwInfo?.physicalGpuName, hasGpuBackend);
    const hasNpu = hwInfo?.availableBackends.some((backend) => backend.type === 'NPU' && backend.isAvailable) ?? false;
    const hardwareMatch =
      inspectedModel.preferredHardware === 'GPU'
        ? gpuStatus.label
        : inspectedModel.preferredHardware === 'NPU'
          ? hasNpu ? 'Runtime available' : 'CPU fallback'
          : 'CPU supported';
    const isInspectedDownloading =
      downloadProgress?.modelId === inspectedModel.id &&
      ['downloading', 'verifying'].includes(downloadProgress.status);
    const isInspectedVerifying =
      isInspectedDownloading && downloadProgress?.status === 'verifying';
    const verificationPercent =
      isInspectedVerifying &&
      downloadProgress?.verificationTotalBytes &&
      downloadProgress.verificationTotalBytes > 0
        ? Math.min(
            100,
            Math.floor(
              ((downloadProgress.verificationBytes ?? 0) / downloadProgress.verificationTotalBytes) * 100
            )
          )
        : null;
    const displayedPercent = isInspectedVerifying
      ? verificationPercent ?? 0
      : downloadProgress?.percentage ?? 0;

    return (
      <KeyboardAvoidingView
        style={[styles.container, { backgroundColor: theme.background }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <SettingsHeader
          title={inspectedModel.name}
          subtitle="Model details and actions"
          onBack={() => setSelectedModelId(null)}
        />
        <SettingsScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {/* Overview Section */}
          <SettingsSection title="Model overview">
            <SettingsRow
              icon="cpu"
              title={inspectedModel.name}
              description={inspectedModel.description}
              value={inspectedModel.parameterCount}
            />
            <SettingsRow
              icon="zap"
              title="Hardware target"
              value={inspectedModel.hardwareTag}
            />
            <SettingsRow
              icon="database"
              title="Download size"
              value={inspectedModel.formattedSize}
            />
            <SettingsRow
              icon="shield"
              title="Quantization format"
              value={inspectedModel.quantization}
            />
            <SettingsRow
              title="Context window"
              value={`${inspectedModel.contextWindow} tokens`}
            />
            <SettingsRow
              title="Recommended RAM"
              value={`~${Math.ceil(inspectedModel.minRamRequirementMb / 1024)} GB`}
            />
            <SettingsRow
              title="Languages"
              value={inspectedModel.languages}
            />
            <SettingsRow
              title="License"
              value={inspectedModel.license}
              last
            />
          </SettingsSection>

          {/* Hardware Backend Information */}
          <SettingsSection title="Hardware Acceleration">
            <View style={[styles.controlCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
              <View style={styles.controlHeader}>
                <View style={[styles.controlIconBox, { backgroundColor: `${theme.accentPrimary}15` }]}>
                  <AppIcon name="zap" size={20} color={theme.accentPrimary} />
                </View>
                <View style={styles.controlHeaderInfo}>
                  <Text style={[styles.controlTitle, { color: theme.textPrimary }]}>Active acceleration</Text>
                  <View style={[styles.infoBadge, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}>
                    <Text style={[styles.infoBadgeText, { color: theme.textSecondary }]}>
                      Active: <Text style={[styles.infoBadgeValue, { color: theme.accentPrimary }]}>{backendName}</Text>
                    </Text>
                  </View>
                </View>
              </View>

              {/* Segmented Selector for Acceleration */}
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
                        {pref}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            {userPreference !== 'GPU' && !hasGpuBackend && hwInfo?.physicalGpuName && (
              <View style={[styles.infoCard, { backgroundColor: theme.isDark ? '#1E3A8A' : '#DBEAFE', borderColor: theme.isDark ? '#3B82F6' : '#60A5FA' }]}>
                <Text style={[styles.infoTitle, { color: theme.isDark ? '#93C5FD' : '#1E40AF' }]}>
                  💡 GPU Detected: {hwInfo.physicalGpuName}
                </Text>
                <Text style={[styles.infoText, { color: theme.isDark ? '#93C5FD' : '#1E40AF' }]}>
                  Your device has a GPU, but this app build doesn't include GPU acceleration yet.
                </Text>
                <TouchableOpacity
                  onPress={() => Linking.openURL('https://github.com/llama-cpp/llama.rn')}
                  style={[styles.infoLink, { borderColor: theme.isDark ? '#3B82F6' : '#60A5FA' }]}
                >
                  <Text style={[styles.infoLinkText, { color: theme.isDark ? '#93C5FD' : '#1E40AF' }]}>
                    Download GPU-enabled build →
                  </Text>
                </TouchableOpacity>
              </View>
            )}
            {!hasGpuBackend && !hwInfo?.physicalGpuName && (
              <SettingsRow
                title="Get GPU support"
                description="Build with llama.rn GPU backend"
                onPress={() => Linking.openURL('https://github.com/llama-cpp/llama.rn')}
              />
            )}
          </SettingsSection>

          <SettingsSection title="Generation settings">
            <View style={[styles.controlCard, { backgroundColor: theme.surface, borderColor: theme.cardBorder, marginBottom: 12 }]}>
              <View style={styles.controlHeaderInfoOnly}>
                <Text style={[styles.controlTitle, { color: theme.textPrimary }]}>Reasoning mode</Text>
                <Text style={[styles.controlSubtitle, { color: theme.textSecondary }]}>
                  Controls when the model reasons internally. Private reasoning is never shown in chat.
                </Text>
              </View>

              {/* Segmented Selector for Reasoning */}
              <View style={[styles.segmentedContainer, { backgroundColor: theme.chipBg, borderColor: theme.chipBorder }]}>
                {(['AUTO', 'ON', 'OFF'] as const).map((mode) => {
                  const isSelected = generationConfig.reasoningMode === mode;
                  return (
                    <TouchableOpacity
                      key={mode}
                      onPress={() => updateConfig({ reasoningMode: mode })}
                      accessibilityRole="button"
                      accessibilityLabel={`Set reasoning mode to ${mode.toLowerCase()}`}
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
                        {mode}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            <SettingsRow
              title="Maximum output tokens"
              description={`Limit generated response length (up to ${Math.min(2048, inspectedModel.contextWindow)} tokens).`}
              value={`${generationConfig.maxTokens}`}
              right={
                <View style={styles.generationStepper}>
                  <TouchableOpacity
                    onPress={() => updateConfig({ maxTokens: Math.max(32, generationConfig.maxTokens - 32) })}
                    accessibilityRole="button"
                    accessibilityLabel="Decrease maximum output tokens"
                    disabled={generationConfig.maxTokens <= 32}
                  >
                    <Text style={[styles.stepperButton, { color: theme.accentPrimary }]}>−</Text>
                  </TouchableOpacity>
                  <Text style={[styles.stepperValue, { color: theme.textPrimary }]}>{generationConfig.maxTokens}</Text>
                  <TouchableOpacity
                    onPress={() => updateConfig({
                      maxTokens: Math.min(Math.min(2048, inspectedModel.contextWindow), generationConfig.maxTokens + 32),
                    })}
                    accessibilityRole="button"
                    accessibilityLabel="Increase maximum output tokens"
                    disabled={generationConfig.maxTokens >= Math.min(2048, inspectedModel.contextWindow)}
                  >
                    <Text style={[styles.stepperButton, { color: theme.accentPrimary }]}>+</Text>
                  </TouchableOpacity>
                </View>
              }
            />
            <SettingsRow
              title="Temperature"
              description={`Lower values are more predictable; higher values are more varied.${batterySaverThrottling ? ' Battery saver caps temperature at 0.4.' : ''}`}
              value={generationConfig.temperature.toFixed(1)}
              right={
                <View style={styles.generationStepper}>
                  <TouchableOpacity
                    onPress={() => updateConfig({ temperature: Math.max(0, Number((generationConfig.temperature - 0.1).toFixed(1))) })}
                    accessibilityRole="button"
                    accessibilityLabel="Decrease temperature"
                    disabled={generationConfig.temperature <= 0}
                  >
                    <Text style={[styles.stepperButton, { color: theme.accentPrimary }]}>−</Text>
                  </TouchableOpacity>
                  <Text style={[styles.stepperValue, { color: theme.textPrimary }]}>{generationConfig.temperature.toFixed(1)}</Text>
                  <TouchableOpacity
                    onPress={() => updateConfig({ temperature: Math.min(2, Number((generationConfig.temperature + 0.1).toFixed(1))) })}
                    accessibilityRole="button"
                    accessibilityLabel="Increase temperature"
                    disabled={generationConfig.temperature >= 2}
                  >
                    <Text style={[styles.stepperButton, { color: theme.accentPrimary }]}>+</Text>
                  </TouchableOpacity>
                </View>
              }
              last
            />
          </SettingsSection>

          {/* Storage Limit Warning Card */}
          {installedCount >= 2 && !isInspectedInstalled ? (
            <View
              style={[
                styles.warningCard,
                {
                  backgroundColor: theme.isDark ? 'rgba(245, 158, 11, 0.08)' : 'rgba(217, 119, 6, 0.08)',
                  borderColor: theme.isDark ? 'rgba(245, 158, 11, 0.28)' : 'rgba(217, 119, 6, 0.25)',
                },
              ]}
            >
              <View
                style={[
                  styles.warningIconBox,
                  { backgroundColor: theme.isDark ? 'rgba(245, 158, 11, 0.15)' : 'rgba(217, 119, 6, 0.15)' },
                ]}
              >
                <AppIcon name="alert" size={18} color={theme.accentWarning} />
              </View>
              <View style={styles.warningContent}>
                <Text style={[styles.warningTitle, { color: theme.accentWarning }]}>
                  Storage limit reached (max {MODEL_STORAGE_LIMIT} models)
                </Text>
                <Text style={[styles.warningDescription, { color: theme.textSecondary }]}>
                  2 models are already stored on this phone. Downloading this model will ask you to remove one existing model first.
                </Text>
              </View>
            </View>
          ) : null}

          {/* Model Actions */}
          <SettingsSection title="Actions">
            {!isInspectedInstalled ? (
              <SettingsRow
                title="Download model"
                description={`Download ${inspectedModel.formattedSize} to run offline (Max ${MODEL_STORAGE_LIMIT} models)`}
                onPress={() => handleDownloadWithLimit(inspectedModel)}
                right={
                  actionLoading ? (
                    <ActivityIndicator size="small" color={theme.accentPrimary} />
                  ) : (
                    <Text style={[styles.action, { color: theme.accentPrimary }]}>Download</Text>
                  )
                }
                last={!isInspectedDownloading && !downloadError}
              />
            ) : (
              <SettingsRow
                icon="check-circle"
                title="Status on device"
                description="Stored privately in app storage"
                value="Installed"
                last={isInspectedCurrent}
              />
            )}

            {isInspectedDownloading ? (
              <SettingsRow
                title={
                  isInspectedVerifying
                    ? `Verifying GGUF format and SHA-256${verificationPercent !== null ? ` · ${verificationPercent}%` : '…'}`
                    : `Downloading · ${downloadProgress?.percentage ?? 0}%`
                }
                footer={
                  <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${displayedPercent}%`,
                          backgroundColor: theme.accentPrimary,
                        },
                      ]}
                    />
                  </View>
                }
                right={
                  <Text
                    style={[styles.action, { color: theme.accentDanger }]}
                    onPress={() => handleCancelDownload(inspectedModel.id)}
                  >
                    Cancel
                  </Text>
                }
                last={!downloadError}
              />
            ) : null}

            {isInspectedInstalled && !isInspectedCurrent ? (
              <SettingsRow
                icon="sparkles"
                title="Set as Primary Model"
                description="Use this model for chat and voice responses"
                onPress={() => handleSelectPrimary(inspectedModel)}
                right={
                  actionLoading ? (
                    <ActivityIndicator size="small" color={theme.accentPrimary} />
                  ) : (
                    <Text style={[styles.action, { color: theme.accentPrimary }]}>Set Primary</Text>
                  )
                }
              />
            ) : null}

            {isInspectedCurrent ? (
              <SettingsRow
                icon="sparkles"
                title="Active Primary Model"
                description={isModelLoaded ? `Loaded on ${backendName}` : 'Selected as primary model'}
                value={isModelLoaded ? 'Active' : 'Standby'}
                onPress={handleToggleLoadActive}
                right={
                  actionLoading ? (
                    <ActivityIndicator size="small" color={theme.accentPrimary} />
                  ) : (
                    <Text
                      style={[
                        styles.action,
                        { color: isModelLoaded ? theme.accentDanger : theme.accentPrimary },
                      ]}
                    >
                      {isModelLoaded ? 'Unload' : 'Load'}
                    </Text>
                  )
                }
              />
            ) : null}

            {isInspectedCurrent && isModelLoaded ? (
              <SettingsRow
                icon="activity"
                title={isHealthChecking ? 'Testing speed…' : 'Test model response'}
                description="Run on-device benchmark query"
                onPress={runHealthCheck}
                right={
                  isHealthChecking ? (
                    <ActivityIndicator size="small" color={theme.accentPrimary} />
                  ) : (
                    <Text style={[styles.action, { color: theme.accentPrimary }]}>Test</Text>
                  )
                }
                last={!healthCheckResponse && !lastError}
              />
            ) : null}

            {healthCheckResponse ? (
              <SettingsRow
                title={healthCheckPassed ? 'Test response verified' : 'Test issue'}
                description={[
                  healthCheckResponse,
                  healthCheckBackend ? `Backend: ${healthCheckBackend}` : null,
                  healthCheckLatencyMs !== null ? `Inference: ${healthCheckLatencyMs} ms` : null,
                  healthCheckTimeToFirstTokenMs !== null ? `First token: ${healthCheckTimeToFirstTokenMs} ms` : null,
                  healthCheckTokensPerSecond !== null ? `${healthCheckTokensPerSecond} tokens/sec` : null,
                ].filter(Boolean).join('\n')}
                danger={!healthCheckPassed}
                last={!lastError}
              />
            ) : null}

            {isInspectedInstalled && !isInspectedCurrent ? (
              <SettingsRow
                icon="trash"
                title="Remove model file"
                description="Delete this model from device storage"
                onPress={() => handleDelete(inspectedModel)}
                danger
                last={!downloadError}
              />
            ) : null}

            {downloadError ? (
              <SettingsRow
                icon="alert"
                title="Notice"
                description={downloadError}
                danger
                last
              />
            ) : null}
          </SettingsSection>

          {/* Compatibility & Best Use */}
          <SettingsSection title="Compatibility & best use">
            <SettingsRow icon="sparkles" title="Best suited for" description={inspectedModel.bestFor} />
            <SettingsRow
              title="Device RAM check"
              description={
                hwProfile.availableRamMb !== null
                  ? `Device has ${Math.round(hwProfile.availableRamMb / 1024)} GB free`
                  : 'Physical memory check'
              }
              value={
                hwProfile.availableRamMb !== null
                  ? hwProfile.availableRamMb + 500 >= inspectedModel.minRamRequirementMb
                    ? 'Compatible'
                    : 'Tight Memory'
                  : 'Unknown'
              }
            />
            <SettingsRow
              title="Hardware match"
              description={
                  inspectedModel.preferredHardware === 'GPU' && !hasGpuBackend
                    ? gpuStatus.description
                    : inspectedModel.preferredHardware === 'NPU' && !hasNpu
                    ? 'This app build has no active NPU inference backend; the model can still run on CPU.'
                    : `Optimized for ${inspectedModel.preferredHardware} inference`
              }
              value={hardwareMatch}
              last
            />
          </SettingsSection>
        </SettingsScrollView>
        {renderModals()}
      </KeyboardAvoidingView>
    );
  }

  // ── CATEGORY MODEL LIST VIEW ──────────────────────────────────────────
  if (selectedFilter) {
    const filterInfo = FILTER_INFO[selectedFilter];
    return (
      <KeyboardAvoidingView
        style={[styles.container, { backgroundColor: theme.background }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <SettingsHeader
          title={filterInfo.title}
          subtitle={filterInfo.subtitle}
          onBack={() => setSelectedFilter(null)}
        />
        <SettingsScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {/* Storage Limit Warning Card */}
          {installedCount >= 2 ? (
            <View
              style={[
                styles.warningCard,
                {
                  backgroundColor: theme.isDark ? 'rgba(245, 158, 11, 0.08)' : 'rgba(217, 119, 6, 0.08)',
                  borderColor: theme.isDark ? 'rgba(245, 158, 11, 0.28)' : 'rgba(217, 119, 6, 0.25)',
                },
              ]}
            >
              <View
                style={[
                  styles.warningIconBox,
                  { backgroundColor: theme.isDark ? 'rgba(245, 158, 11, 0.15)' : 'rgba(217, 119, 6, 0.15)' },
                ]}
              >
                <AppIcon name="alert" size={18} color={theme.accentWarning} />
              </View>
              <View style={styles.warningContent}>
                <Text style={[styles.warningTitle, { color: theme.accentWarning }]}>
                  Storage limit reached (max 2 models)
                </Text>
                <Text style={[styles.warningDescription, { color: theme.textSecondary }]}>
                  2 models are currently stored. Downloading another model requires replacing one of your existing models.
                </Text>
              </View>
            </View>
          ) : null}

          <SettingsSection title={`${filterInfo.title} (${filteredModels.length})`}>
            {filteredModels.map((model, index) => {
              const isCurrent = model.id === activeModelId;
              const isInstalled = !!installedModels[model.id];
              const isBest = model.id === recommended.model.id;
              return (
                <SettingsRow
                  key={model.id}
                  icon="cpu"
                  title={model.name}
                  description={`${model.hardwareTag} · ${model.formattedSize} · ${model.parameterCount}`}
                  value={
                    isCurrent
                      ? 'Primary'
                      : isInstalled
                      ? 'Downloaded'
                      : isBest
                      ? 'Recommended'
                      : undefined
                  }
                  onPress={() => setSelectedModelId(model.id)}
                  last={index === filteredModels.length - 1}
                />
              );
            })}
          </SettingsSection>
        </SettingsScrollView>
        {renderModals()}
      </KeyboardAvoidingView>
    );
  }

  // ── MAIN AI MODELS VIEW ────────────────────────────────────────────────
  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <SettingsHeader
        title="AI models"
        subtitle={`Choose from ${AvailableModels.length} local models (${installedCount}/${MODEL_STORAGE_LIMIT} downloaded)`}
        onBack={onBack}
      />
      <SettingsScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {/* Storage Limit Warning Card */}
        <View
          style={[
            styles.warningCard,
            {
              backgroundColor: theme.isDark ? 'rgba(245, 158, 11, 0.08)' : 'rgba(217, 119, 6, 0.08)',
              borderColor: theme.isDark ? 'rgba(245, 158, 11, 0.28)' : 'rgba(217, 119, 6, 0.25)',
            },
          ]}
        >
          <View
            style={[
              styles.warningIconBox,
              { backgroundColor: theme.isDark ? 'rgba(245, 158, 11, 0.15)' : 'rgba(217, 119, 6, 0.15)' },
            ]}
          >
            <AppIcon name="alert" size={18} color={theme.accentWarning} />
          </View>
          <View style={styles.warningContent}>
            <Text style={[styles.warningTitle, { color: theme.accentWarning }]}>
              Storage limit (max {MODEL_STORAGE_LIMIT} models)
            </Text>
            <Text style={[styles.warningDescription, { color: theme.textSecondary }]}>
              {installedCount >= 2
                ? `Limit reached (${MODEL_STORAGE_LIMIT} of ${MODEL_STORAGE_LIMIT} models downloaded). You must remove an existing model to download a new one.`
                : `${installedCount} of ${MODEL_STORAGE_LIMIT} models downloaded. You can store up to ${MODEL_STORAGE_LIMIT} models offline to preserve private storage.`}
            </Text>
          </View>
        </View>

        {/* Active Primary Model Card */}
        <SettingsSection title="Primary Assistant Model">
          <SettingsRow
            icon="cpu"
            title={activeModel.name}
            description={`${activeModel.hardwareTag} · ${isModelLoaded ? `Active on ${activeBackend}` : modelInstalled ? 'Downloaded & Ready' : 'Not installed'}`}
            value={isModelLoaded ? 'Active' : modelInstalled ? 'Downloaded' : 'Available'}
            onPress={() => setSelectedModelId(activeModel.id)}
          />
          <SettingsRow
            title={
              isModelLoaded
                ? 'Unload model'
                : modelInstalled
                ? 'Load into hardware'
                : 'Download and load'
            }
            description={
              isModelLoaded
                ? `Running on ${backendName}`
                : modelInstalled
                ? 'Ready to load into memory'
                : `Download ${activeModel.formattedSize} to run offline`
            }
            onPress={handleToggleLoadActive}
            right={
              actionLoading ? (
                <ActivityIndicator size="small" color={theme.accentPrimary} />
              ) : (
                <Text
                  style={[
                    styles.action,
                    { color: isModelLoaded ? theme.accentDanger : theme.accentPrimary },
                  ]}
                >
                  {isModelLoaded ? 'Unload' : modelInstalled ? 'Load' : 'Download'}
                </Text>
              )
            }
            last
          />
        </SettingsSection>

        {/* Suggested Model Based on Hardware */}
        <SettingsSection title="Suggested for your device">
          <SettingsRow
            icon="zap"
            title={recommended.model.name}
            description={`${recommended.model.hardwareTag} · ${recommended.reason}`}
            value={recommended.model.id === activeModelId ? 'Active' : installedModels[recommended.model.id] ? 'Installed' : 'Optimal'}
            onPress={() => setSelectedModelId(recommended.model.id)}
            last
          />
        </SettingsSection>

        {/* Filter by hardware */}
        <SettingsSection title="Filter by hardware">
          <SettingsRow
            title="Supported models"
            description={`Browse ${countAll} models supported on this device`}
            value={`${countAll} models`}
            onPress={() => setSelectedFilter('ALL')}
          />
          <SettingsRow
            title="Recommended"
            description="Optimal balance for everyday voice assistant"
            value={`${countRecommended} models`}
            onPress={() => setSelectedFilter('RECOMMENDED')}
          />
          {hasGpuBackend && (
            <SettingsRow
              title="GPU acceleration"
              description="GPU-accelerated models (OpenCL)"
              value={`${countGpu} models`}
              onPress={() => setSelectedFilter('GPU')}
            />
          )}
          <SettingsRow
            title="CPU low power"
            description="Lightweight models with lowest battery drain"
            value={`${countCpu} models`}
            onPress={() => setSelectedFilter('CPU')}
            last={!hasNpuBackend}
          />
          {hasNpuBackend && (
            <SettingsRow
              title="NPU / Hexagon"
              description="Quantized INT8 models for neural processing"
              value={`${countNpu} models`}
              onPress={() => setSelectedFilter('NPU')}
              last
            />
          )}
        </SettingsSection>
      </SettingsScrollView>
      {renderModals()}
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  action: { fontSize: 13, fontWeight: '700' },
  generationStepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepperButton: { fontSize: 22, fontWeight: '600', minWidth: 24, textAlign: 'center' },
  stepperValue: { fontSize: 13, fontWeight: '700', minWidth: 38, textAlign: 'center' },
  progressTrack: { height: 7, borderRadius: 4, overflow: 'hidden', marginTop: 8 },
  progressFill: { height: '100%', borderRadius: 4 },
  warningCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  warningIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  warningContent: {
    flex: 1,
  },
  warningTitle: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.1,
    marginBottom: 3,
  },
  warningDescription: {
    fontSize: 12,
    lineHeight: 17,
  },
  replaceChoiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    gap: 10,
  },
  replaceChoiceTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  replaceChoiceMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  infoCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginTop: 8,
    marginBottom: 8,
  },
  infoTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  infoText: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 8,
  },
  infoLink: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  infoLinkText: {
    fontSize: 12,
    fontWeight: '600',
  },
  replaceChoiceBtn: {
    fontSize: 13,
    fontWeight: '700',
  },
  controlCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 8,
  },
  controlHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  controlIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  controlHeaderInfo: {
    flex: 1,
  },
  controlHeaderInfoOnly: {
    marginBottom: 12,
  },
  controlTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  controlSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  infoBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 4,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  infoBadgeText: {
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 16,
  },
  infoBadgeValue: {
    fontWeight: '700',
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
});
