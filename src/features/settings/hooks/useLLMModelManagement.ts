import { useState, useCallback, useEffect } from 'react';
import { useModelStore } from '../../../state/useModelStore';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import {
  AvailableModels,
  getRecommendedModelForDevice,
  isModelSupportedByDevice,
  type ModelInfo,
} from '../../../constants/ModelCatalog';
import {
  ModelDownloader,
  MODEL_STORAGE_LIMIT,
  type DownloadProgress,
} from '../../../engine/ai/ModelDownloader';
import {
  HardwareAccelerationDetector,
  type HardwareDetectionResult,
} from '../../../engine/ai/HardwareAccelerationDetector';
import { DeviceCapabilityService } from '../../../engine/ai/DeviceCapabilityService';

const modelDownloader = new ModelDownloader();

export type ModelFilter = 'ALL' | 'RECOMMENDED' | 'GPU' | 'CPU' | 'NPU';

export function useLLMModelManagement() {
  const { activeModelId, setActiveModel, isModelLoaded, setModelLoaded } = useModelStore();
  const { loadModel, unloadModel, isHealthChecking } = useLLMHealthStore();

  const [selectedFilter, setSelectedFilter] = useState<ModelFilter | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [installedModels, setInstalledModels] = useState<Record<string, boolean>>({});
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [hwInfo, setHwInfo] = useState<HardwareDetectionResult | null>(null);
  const [deleteConfirmModel, setDeleteConfirmModel] = useState<ModelInfo | null>(null);
  const [replaceTargetModel, setReplaceTargetModel] = useState<{
    target: ModelInfo;
    installed: ModelInfo[];
  } | null>(null);

  const hwProfile = DeviceCapabilityService.getHardwareProfile();
  const hasGpuBackend = hwInfo?.availableBackends?.some((b) => b.type === 'GPU' && b.isAvailable) ?? false;
  const hasNpuBackend = hwInfo?.availableBackends?.some((b) => b.type === 'NPU' && b.isAvailable) ?? false;
  const recommended = getRecommendedModelForDevice(
    hwProfile.totalRamMb,
    hasGpuBackend,
    hwProfile.availableRamMb
  );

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

  const supportedModels = AvailableModels.filter((model) => {
    if (installedModels[model.id]) return true;
    return isModelSupportedByDevice(model, hwProfile.totalRamMb, hasGpuBackend, hasNpuBackend);
  });

  const filteredModels = supportedModels.filter((model) => {
    if (selectedFilter === 'RECOMMENDED') return model.isRecommended;
    if (selectedFilter === 'GPU') return model.preferredHardware === 'GPU' || model.preferredHardware === 'BALANCED';
    if (selectedFilter === 'CPU') return model.preferredHardware === 'CPU';
    if (selectedFilter === 'NPU') return model.preferredHardware === 'NPU';
    return true;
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
      console.warn('[useLLMModelManagement] Could not cancel download:', err);
      setDownloadError(err instanceof Error ? err.message : 'Could not cancel download.');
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

  const handleToggleLoadActive = async (activeModel: ModelInfo) => {
    setActionLoading(true);
    setDownloadError(null);
    try {
      if (isModelLoaded) {
        await unloadModel();
        setModelLoaded(false);
      } else {
        const loaded = await loadModel(activeModel.name, activeModel.id);
        setModelLoaded(loaded);
      }
    } catch (err: any) {
      setDownloadError(err?.message || 'Could not toggle model state.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteModel = async (model: ModelInfo) => {
    setActionLoading(true);
    setDownloadError(null);
    try {
      if (isModelLoaded && activeModelId === model.id) {
        await unloadModel();
        setModelLoaded(false);
      }
      await modelDownloader.deleteModel(model.id);
      setInstalledModels((prev) => ({ ...prev, [model.id]: false }));
      setDeleteConfirmModel(null);
      if (activeModelId === model.id) {
        const otherInstalled = AvailableModels.find(
          (m) => m.id !== model.id && installedModels[m.id]
        );
        if (otherInstalled) {
          setActiveModel(otherInstalled.id);
          const loaded = await loadModel(otherInstalled.name, otherInstalled.id);
          setModelLoaded(loaded);
        }
      }
    } catch (err: any) {
      setDownloadError(err?.message || 'Could not delete model.');
    } finally {
      setActionLoading(false);
    }
  };

  return {
    activeModelId,
    isModelLoaded,
    isHealthChecking,
    selectedFilter,
    setSelectedFilter,
    selectedModelId,
    setSelectedModelId,
    actionLoading,
    installedModels,
    downloadProgress,
    downloadError,
    hwInfo,
    deleteConfirmModel,
    setDeleteConfirmModel,
    replaceTargetModel,
    setReplaceTargetModel,
    hwProfile,
    hasGpuBackend,
    hasNpuBackend,
    recommended,
    supportedModels,
    filteredModels,
    handleDownloadWithLimit,
    confirmReplaceAndDownload,
    handleCancelDownload,
    handleSelectPrimary,
    handleToggleLoadActive,
    handleDeleteModel,
    refreshModels,
  };
}
