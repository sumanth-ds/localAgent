import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { SettingsScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { useModelStore } from '../../../state/useModelStore';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme } from '../../../constants/DesignTokens';
import { AIOrchestrator } from '../../../engine/orchestrator/AIOrchestrator';
import { ModelDownloader, PRIMARY_MODEL_ID, type DownloadProgress } from '../../../engine/ai/ModelDownloader';

interface LLMModelSettingsScreenProps { onBack: () => void; }
const orchestrator = new AIOrchestrator();
const modelDownloader = new ModelDownloader();

export const LLMModelSettingsScreen: React.FC<LLMModelSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { models, activeModelId, setActiveModel, isModelLoaded, setModelLoaded } = useModelStore();
  const { loadModel, unloadModel, runtimeName } = useLLMHealthStore();
  const { config, contextLength, setContextLength } = useSettingsStore();
  const [testPrompt, setTestPrompt] = useState('What tools can you run offline?');
  const [testResponse, setTestResponse] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [modelInstalled, setModelInstalled] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const activeModel = models.find((item) => item.id === activeModelId) || models[0];

  useEffect(() => {
    if (activeModelId !== PRIMARY_MODEL_ID) setActiveModel(PRIMARY_MODEL_ID);
  }, [activeModelId, setActiveModel]);
  useEffect(() => {
    let mounted = true;
    modelDownloader.isModelInstalled().then((installed) => {
      if (!mounted) return;
      setModelInstalled(installed);
      useLLMHealthStore.setState({ modelAvailability: installed ? 'Installed' : 'Not Installed', modelStatus: 'Unavailable', modelStorageBytes: installed ? 491400032 : 0 });
      if (!installed) setModelLoaded(false);
    });
    return () => { mounted = false; };
  }, [setModelLoaded]);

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
          if (!await modelDownloader.downloadModel(PRIMARY_MODEL_ID)) throw new Error('The model download did not complete.');
          setModelInstalled(true);
          useLLMHealthStore.setState({ modelAvailability: 'Installed', modelStorageBytes: 491400032 });
        }
        const loaded = await loadModel(activeModel.name);
        setModelLoaded(loaded);
        if (!loaded) setDownloadError(useLLMHealthStore.getState().lastError || 'Model could not be loaded.');
      }
    } catch (error: any) {
      setDownloadError(error?.message || 'Model download failed.');
    } finally { setActionLoading(false); }
  };

  const handleRunTestInference = async () => {
    if (!testPrompt.trim()) return;
    setIsTesting(true);
    setTestResponse(null);
    try { setTestResponse(await orchestrator.processUtterance(testPrompt.trim())); }
    catch (error: any) { setTestResponse(`Inference error: ${error.message}`); }
    finally { setIsTesting(false); }
  };

  const stateLabel = isModelLoaded ? 'Ready' : modelInstalled ? 'Downloaded · not loaded' : 'Not downloaded';
  return (
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <SettingsHeader title="AI model" subtitle="Download and manage local AI" onBack={onBack} />
      <SettingsScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <SettingsSection title="Local model">
          <SettingsRow icon="cpu" title={activeModel.name} description={runtimeName} value={stateLabel} />
          <SettingsRow title="Model size" description={`${activeModel.parameterCount} parameters · ${activeModel.quantization}`} value={activeModel.formattedSize} />
          <SettingsRow title={isModelLoaded ? 'Unload model' : modelInstalled ? 'Load model' : 'Download model'} description={modelInstalled ? 'Saved in private app storage' : 'First download needs an internet connection'} onPress={handleToggleLoad} right={actionLoading ? <ActivityIndicator size="small" color={theme.accentPrimary} /> : <Text style={[styles.action, { color: theme.accentPrimary }]}>{isModelLoaded ? 'Unload' : modelInstalled ? 'Load' : 'Download'}</Text>} last={!downloadProgress && !downloadError} />
          {downloadProgress && (downloadProgress.status === 'downloading' || downloadProgress.status === 'verifying') ? <SettingsRow title={downloadProgress.status === 'verifying' ? 'Checking model file' : `Downloading · ${downloadProgress.percentage}%`} footer={<View style={[styles.progressTrack, { backgroundColor: theme.border }]}><View style={[styles.progressFill, { width: `${downloadProgress.percentage}%`, backgroundColor: theme.accentPrimary }]} /></View>} last={!downloadError} /> : null}
          {downloadError ? <SettingsRow icon="alert" title="Model issue" description={downloadError} danger last /> : null}
        </SettingsSection>

        <SettingsSection title="Inference settings">
          <SettingsRow icon="sliders" title="Context size" description="Amount of recent text the model can consider" right={<View style={styles.choices}>{[1024, 2048, 4096].map((size) => <TouchableOpacity key={size} onPress={() => setContextLength(size)} accessibilityRole="button" accessibilityState={{ selected: contextLength === size }}><Text style={[styles.choice, { color: contextLength === size ? theme.accentPrimary : theme.textSecondary }]}>{size}</Text></TouchableOpacity>)}</View>} />
          <SettingsRow title="Temperature" description="Response variation" value={`${config.temperature}`} />
          <SettingsRow title="Top-P" description="Token selection range" value={`${config.topP}`} last />
        </SettingsSection>

        <SettingsSection title="Try a prompt">
          <SettingsRow title="Test local inference" description="This prompt is processed by the on-device model." footer={<TextInput style={[styles.input, { backgroundColor: theme.surfaceElevated, borderColor: theme.border, color: theme.textPrimary }]} value={testPrompt} onChangeText={setTestPrompt} placeholder="Enter a test prompt" placeholderTextColor={theme.textMuted} />} />
          <SettingsRow title={isTesting ? 'Running test…' : 'Run test'} description={isTesting ? 'Waiting for the local model' : 'Send a test prompt to the local model'} onPress={handleRunTestInference} right={isTesting ? <ActivityIndicator size="small" color={theme.accentPrimary} /> : <Text style={[styles.action, { color: theme.accentPrimary }]}>Run</Text>} />
          {testResponse ? <SettingsRow title="Response" description={testResponse} last /> : null}
        </SettingsSection>
      </SettingsScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  action: { fontSize: 13, fontWeight: '700' },
  choices: { flexDirection: 'row', gap: 9 },
  choice: { fontSize: 12, fontWeight: '700', paddingHorizontal: 2 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
  progressTrack: { height: 7, borderRadius: 4, overflow: 'hidden', marginTop: 8 },
  progressFill: { height: '100%', borderRadius: 4 },
});
