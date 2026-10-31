import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { SettingsScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { AppIcon } from '../../components/AppIcon';
import { useModelStore } from '../../../state/useModelStore';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useTheme } from '../../../constants/DesignTokens';
import { AvailableModels } from '../../../constants/ModelCatalog';
import { ModelDownloader, PRIMARY_MODEL_ID, type DownloadProgress } from '../../../engine/ai/ModelDownloader';

interface LLMModelSettingsScreenProps { onBack: () => void; }
const modelDownloader = new ModelDownloader();

export const LLMModelSettingsScreen: React.FC<LLMModelSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { activeModelId, setActiveModel, isModelLoaded, setModelLoaded } = useModelStore();
  const { loadModel, unloadModel } = useLLMHealthStore();
  const [actionLoading, setActionLoading] = useState(false);
  const [installedModels, setInstalledModels] = useState<Record<string, boolean>>({});
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const activeModel = AvailableModels.find((item) => item.id === activeModelId) || AvailableModels[0];
  const modelInstalled = !!installedModels[activeModel.id];

  const refreshModels = useCallback(async () => {
    const statuses = await Promise.all(AvailableModels.map(async (model) => [model.id, await modelDownloader.isModelInstalled(model.id)] as const));
    setInstalledModels(Object.fromEntries(statuses));
  }, []);

  useEffect(() => { void refreshModels(); }, [refreshModels]);

  const selectModel = async (modelId: string) => {
    if (modelId === activeModelId || actionLoading) return;
    setActionLoading(true);
    try {
      if (isModelLoaded) {
        await unloadModel();
        setModelLoaded(false);
      }
      setActiveModel(modelId);
      setDownloadError(null);
    } catch (error: any) {
      setDownloadError(error?.message || 'Could not switch models.');
    } finally { setActionLoading(false); }
  };

  const handleToggleLoad = async () => {
    setActionLoading(true);
    setDownloadError(null);
    try {
      if (isModelLoaded) {
        await unloadModel();
        setModelLoaded(false);
      } else {
        if (!modelInstalled) {
          modelDownloader.setProgressCallback(setDownloadProgress);
          if (!await modelDownloader.downloadModel(activeModel.id)) throw new Error('The model download did not complete.');
          setInstalledModels((current) => ({ ...current, [activeModel.id]: true }));
          useLLMHealthStore.setState({ modelAvailability: 'Installed', modelStorageBytes: activeModel.fileSizeBytes });
        }
        const loaded = await loadModel(activeModel.name, activeModel.id);
        setModelLoaded(loaded);
        if (!loaded) setDownloadError(useLLMHealthStore.getState().lastError || 'Model could not be loaded.');
      }
    } catch (error: any) {
      setDownloadError(error?.message || 'Model download failed.');
    } finally { setActionLoading(false); }
  };

  const handleDelete = () => Alert.alert('Remove this model?', `Delete ${activeModel.name} (${activeModel.formattedSize}) from this device? You can download it again later.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => {
      try {
        if (isModelLoaded) { await unloadModel(); setModelLoaded(false); }
        await modelDownloader.deleteModel(activeModel.id);
        setInstalledModels((current) => ({ ...current, [activeModel.id]: false }));
        if (activeModel.id === activeModelId) setActiveModel(PRIMARY_MODEL_ID);
      } catch (error: any) { setDownloadError(error?.message || 'Could not remove this model.'); }
    } },
  ]);

  const stateLabel = isModelLoaded ? 'Loaded' : modelInstalled ? 'Downloaded' : 'Not downloaded';
  const inProgress = downloadProgress?.modelId === activeModel.id && ['downloading', 'verifying'].includes(downloadProgress.status);
  return (
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <SettingsHeader title="AI models" subtitle="Choose the model that runs on this phone" onBack={onBack} />
      <SettingsScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <SettingsSection title="Model library">
          {AvailableModels.map((model, index) => {
            const selected = model.id === activeModelId;
            const installed = !!installedModels[model.id];
            return <SettingsRow
              key={model.id}
              icon="cpu"
              title={model.name}
              description={`${model.formattedSize} · ${model.parameterCount} parameters · ${Math.ceil(model.minRamRequirementMb / 1024)} GB RAM recommended`}
              right={<View style={styles.rowRight}><Text style={[styles.status, { color: selected ? theme.accentPrimary : theme.textMuted }]}>{selected ? 'Selected' : installed ? 'Downloaded' : 'Available'}</Text>{selected ? <AppIcon name="check-circle" size={18} color={theme.accentPrimary} /> : <AppIcon name="chevron-right" size={18} color={theme.textMuted} />}</View>}
              onPress={() => selectModel(model.id)}
              last={index === AvailableModels.length - 1}
            />;
          })}
        </SettingsSection>

        <SettingsSection title="About this model">
          <SettingsRow icon="sparkles" title="Best for" description={activeModel.bestFor} />
          <SettingsRow title="Model size" value={activeModel.formattedSize} />
          <SettingsRow title="Quantization" value={activeModel.quantization} />
          <SettingsRow title="Languages" value={activeModel.languages} />
          <SettingsRow title="Recommended phone memory" value={`${Math.ceil(activeModel.minRamRequirementMb / 1024)} GB`} />
          <SettingsRow title="License" value={activeModel.license} last />
        </SettingsSection>

        <SettingsSection title="On-device model">
          <SettingsRow icon="cpu" title={activeModel.name} description={activeModel.description} value={stateLabel} />
          <SettingsRow
            title={isModelLoaded ? 'Unload model' : modelInstalled ? 'Load model' : 'Download and load'}
            description={modelInstalled ? 'Stored privately on this phone' : 'Downloads once, then runs offline'}
            onPress={handleToggleLoad}
            right={actionLoading ? <ActivityIndicator size="small" color={theme.accentPrimary} /> : <Text style={[styles.action, { color: theme.accentPrimary }]}>{isModelLoaded ? 'Unload' : modelInstalled ? 'Load' : 'Download'}</Text>}
            last={!inProgress && !downloadError}
          />
          {inProgress ? <SettingsRow title={downloadProgress?.status === 'verifying' ? 'Checking downloaded file' : `Downloading · ${downloadProgress?.percentage ?? 0}%`} footer={<View style={[styles.progressTrack, { backgroundColor: theme.border }]}><View style={[styles.progressFill, { width: `${downloadProgress?.percentage ?? 0}%`, backgroundColor: theme.accentPrimary }]} /></View>} last={!downloadError} /> : null}
          {modelInstalled && activeModel.id !== PRIMARY_MODEL_ID && !isModelLoaded ? <SettingsRow icon="trash" title="Remove model" description="Free this model’s storage space" onPress={handleDelete} danger last={!downloadError} /> : null}
          {downloadError ? <SettingsRow icon="alert" title="Model issue" description={downloadError} danger last /> : null}
        </SettingsSection>
      </SettingsScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  action: { fontSize: 13, fontWeight: '700' },
  rowRight: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  status: { fontSize: 11, fontWeight: '600' },
  progressTrack: { height: 7, borderRadius: 4, overflow: 'hidden', marginTop: 8 },
  progressFill: { height: '100%', borderRadius: 4 },
});
