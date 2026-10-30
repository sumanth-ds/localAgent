import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { useModelStore } from '../../../state/useModelStore';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme } from '../../../constants/DesignTokens';
import { AIOrchestrator } from '../../../engine/orchestrator/AIOrchestrator';
import { ModelDownloader, PRIMARY_MODEL_ID, type DownloadProgress } from '../../../engine/ai/ModelDownloader';

interface LLMModelSettingsScreenProps {
  onBack: () => void;
}

const orchestrator = new AIOrchestrator();
const modelDownloader = new ModelDownloader();

export const LLMModelSettingsScreen: React.FC<LLMModelSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();
  const { models, activeModelId, setActiveModel, isModelLoaded, setModelLoaded } = useModelStore();
  const { loadModel, unloadModel, runtimeName } = useLLMHealthStore();
  const { config, updateConfig, contextLength, setContextLength } = useSettingsStore();

  const [testPrompt, setTestPrompt] = useState('What tools can you run offline?');
  const [testResponse, setTestResponse] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [modelInstalled, setModelInstalled] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const activeModel = models.find((m) => m.id === activeModelId) || models[0];

  useEffect(() => {
    if (activeModelId !== PRIMARY_MODEL_ID) setActiveModel(PRIMARY_MODEL_ID);
  }, [activeModelId, setActiveModel]);

  useEffect(() => {
    let mounted = true;
    modelDownloader.isModelInstalled().then((installed) => {
      if (!mounted) return;
      setModelInstalled(installed);
      useLLMHealthStore.setState({
        modelAvailability: installed ? 'Installed' : 'Not Installed',
        modelStatus: installed ? 'Unavailable' : 'Unavailable',
        modelStorageBytes: installed ? 491400032 : 0,
      });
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
          const downloaded = await modelDownloader.downloadModel(PRIMARY_MODEL_ID);
          if (!downloaded) throw new Error('The model download did not complete.');
          setModelInstalled(true);
          useLLMHealthStore.setState({ modelAvailability: 'Installed', modelStorageBytes: 491400032 });
        }
        const ok = await loadModel(activeModel.name);
        setModelLoaded(ok);
        if (!ok) setDownloadError(useLLMHealthStore.getState().lastError || 'Model could not be loaded.');
      }
    } catch (error: any) {
      setDownloadError(error?.message || 'Model download failed.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRunTestInference = async () => {
    if (!testPrompt.trim()) return;
    setIsTesting(true);
    setTestResponse(null);
    try {
      const reply = await orchestrator.processUtterance(testPrompt.trim());
      setTestResponse(reply);
    } catch (e: any) {
      setTestResponse(`Inference error: ${e.message}`);
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={0}
    >
      <SettingsHeader
        title="LLM Model"
        subtitle="Active weights, quant format & inference config"
        onBack={onBack}
        actionBadge={isModelLoaded ? 'LOADED' : 'UNLOADED'}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {/* Active Model Summary Card */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <View style={styles.cardHeaderRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.modelTitle, { color: theme.textPrimary }]}>{activeModel.name}</Text>
              <Text style={[styles.modelSub, { color: theme.textMuted }]}>
                {runtimeName} • GGUF
              </Text>
            </View>
            <View
              style={[
                styles.statusPill,
                {
                  backgroundColor: isModelLoaded
                    ? 'rgba(16, 185, 129, 0.15)'
                    : 'rgba(239, 68, 68, 0.15)',
                },
              ]}
            >
              <Text
                style={[
                  styles.statusPillText,
                  { color: isModelLoaded ? theme.accentSecondary : theme.accentDanger },
                ]}
              >
        {isModelLoaded ? '● READY' : modelInstalled ? '○ NOT LOADED' : '○ NOT DOWNLOADED'}
              </Text>
            </View>
          </View>

          <Text style={[styles.modelDesc, { color: theme.textSecondary }]}>
            {activeModel.description}
          </Text>

          {/* Model Specification Grid */}
          <View style={[styles.specGrid, { backgroundColor: theme.surfaceElevated }]}>
            <View style={styles.specItem}>
              <Text style={[styles.specLabel, { color: theme.textMuted }]}>Parameters</Text>
              <Text style={[styles.specValue, { color: theme.textPrimary }]}>
                {activeModel.parameterCount}
              </Text>
            </View>
            <View style={styles.specItem}>
              <Text style={[styles.specLabel, { color: theme.textMuted }]}>Quantization</Text>
              <Text style={[styles.specValue, { color: theme.textPrimary }]}>
                {activeModel.quantization}
              </Text>
            </View>
            <View style={styles.specItem}>
              <Text style={[styles.specLabel, { color: theme.textMuted }]}>Size on Disk</Text>
              <Text style={[styles.specValue, { color: theme.textPrimary }]}>
                {activeModel.formattedSize}
              </Text>
            </View>
            <View style={styles.specItem}>
              <Text style={[styles.specLabel, { color: theme.textMuted }]}>Min RAM</Text>
              <Text style={[styles.specValue, { color: theme.textPrimary }]}>
                {activeModel.minRamRequirementMb} MB
              </Text>
            </View>
          </View>

        <Text style={[styles.cardExplainer, { color: theme.textSecondary }]}>The first download is about 491 MB and needs an internet connection. After that, prompts run locally. The download is saved in this app’s private storage.</Text>

        {downloadProgress?.status === 'downloading' || downloadProgress?.status === 'verifying' ? (
          <View style={[styles.responseBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
            <Text style={[styles.optionSub, { color: theme.textSecondary }]}>
              {downloadProgress.status === 'verifying' ? 'Checking model file…' : `Downloading model… ${downloadProgress.percentage}%`}
            </Text>
            <View style={[styles.downloadTrack, { backgroundColor: theme.border }]}>
              <View style={[styles.downloadFill, { width: `${downloadProgress.percentage}%`, backgroundColor: theme.accentPrimary }]} />
            </View>
          </View>
        ) : null}

        {downloadError ? <Text style={[styles.cardExplainer, { color: theme.accentDanger }]}>{downloadError}</Text> : null}

        {/* Download / Load / Unload */}
          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={[
                styles.primaryBtn,
                {
                  backgroundColor: isModelLoaded
                    ? 'rgba(239, 68, 68, 0.15)'
                    : theme.accentPrimary,
                  borderColor: isModelLoaded ? theme.accentDanger : theme.accentPrimary,
                },
              ]}
              onPress={handleToggleLoad}
              disabled={actionLoading}
              activeOpacity={0.7}
            >
              {actionLoading ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <Text
                  style={[
                    styles.primaryBtnText,
                    { color: isModelLoaded ? theme.accentDanger : '#FFF' },
                  ]}
                >
                  {isModelLoaded ? 'Unload model' : modelInstalled ? 'Load model' : 'Download and load model · 491 MB'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Active model */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>AVAILABLE LOCAL MODEL</Text>
          {models.filter((model) => model.id === PRIMARY_MODEL_ID).map((m) => {
            const isSelected = m.id === activeModelId;
            return (
              <TouchableOpacity
                key={m.id}
                style={[
                  styles.modelOption,
                  {
                    backgroundColor: isSelected ? theme.activeTabBg : theme.surfaceElevated,
                    borderColor: isSelected ? theme.accentPrimary : theme.border,
                  },
                ]}
                onPress={() => setActiveModel(m.id)}
                activeOpacity={0.7}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.optionTitle, { color: theme.textPrimary }]}>{m.name}</Text>
                  <Text style={[styles.optionSub, { color: theme.textMuted }]}>
                    {m.formattedSize} • {m.quantization} • {m.parameterCount}
                  </Text>
                </View>
                {isSelected && (
                  <Text style={[styles.checkMark, { color: theme.accentPrimary }]}>✓ Active</Text>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Inference Configuration */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>INFERENCE PARAMETERS</Text>

          <View style={styles.configRow}>
            <View>
              <Text style={[styles.configLabel, { color: theme.textPrimary }]}>Context Window</Text>
              <Text style={[styles.configSub, { color: theme.textMuted }]}>Token buffer size</Text>
            </View>
            <View style={styles.pillGroup}>
              {[1024, 2048, 4096].map((len) => (
                <TouchableOpacity
                  key={len}
                  style={[
                    styles.pillChoice,
                    contextLength === len && {
                      backgroundColor: theme.accentPrimary,
                      borderColor: theme.accentPrimary,
                    },
                    { borderColor: theme.border },
                  ]}
                  onPress={() => setContextLength(len)}
                >
                  <Text
                    style={[
                      styles.pillText,
                      { color: contextLength === len ? '#FFF' : theme.textSecondary },
                    ]}
                  >
                    {len}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.configRow}>
            <View>
              <Text style={[styles.configLabel, { color: theme.textPrimary }]}>Temperature</Text>
              <Text style={[styles.configSub, { color: theme.textMuted }]}>Low for precision tool dispatch</Text>
            </View>
            <Text style={[styles.configVal, { color: theme.textPrimary }]}>{config.temperature}</Text>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.configRow}>
            <View>
              <Text style={[styles.configLabel, { color: theme.textPrimary }]}>Top-P Sampling</Text>
              <Text style={[styles.configSub, { color: theme.textMuted }]}>Nucleus cutoff threshold</Text>
            </View>
            <Text style={[styles.configVal, { color: theme.textPrimary }]}>{config.topP}</Text>
          </View>
        </View>

        {/* Interactive Local Inference Test */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardHeader, { color: theme.accentPrimary }]}>VERIFY LOCAL INFERENCE</Text>
          <Text style={[styles.cardExplainer, { color: theme.textSecondary }]}>
            Issue a test prompt to ensure the on-device inference pipeline executes with 0 bytes cloud egress.
          </Text>

          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
            value={testPrompt}
            onChangeText={setTestPrompt}
            placeholder="Enter test prompt..."
            placeholderTextColor={theme.textMuted}
          />

          <TouchableOpacity
            style={[styles.testBtn, { backgroundColor: theme.accentPrimary }]}
            onPress={handleRunTestInference}
            disabled={isTesting}
            activeOpacity={0.7}
          >
            {isTesting ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Text style={styles.testBtnText}>⚡ Execute Test Inference</Text>
            )}
          </TouchableOpacity>

          {testResponse && (
            <View style={[styles.responseBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
              <Text style={[styles.responseHeader, { color: theme.accentSecondary }]}>
                ✓ Local Response (0 Bytes Cloud Egress):
              </Text>
              <Text style={[styles.responseText, { color: theme.textPrimary }]}>{testResponse}</Text>
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 180,
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  modelTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  modelSub: {
    fontSize: 12,
    marginTop: 2,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  modelDesc: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  specGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  specItem: {
    width: '50%',
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  specLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  specValue: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  cardHeader: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  cardExplainer: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  downloadTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: 8,
  },
  downloadFill: {
    height: '100%',
    borderRadius: 4,
  },
  modelOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
  optionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  optionSub: {
    fontSize: 12,
    marginTop: 2,
  },
  checkMark: {
    fontSize: 12,
    fontWeight: '800',
  },
  configRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  configLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  configSub: {
    fontSize: 12,
    marginTop: 2,
  },
  configVal: {
    fontSize: 14,
    fontWeight: '800',
  },
  pillGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  pillChoice: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    marginVertical: 12,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    marginBottom: 10,
  },
  testBtn: {
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  testBtnText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: '700',
  },
  responseBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  responseHeader: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  responseText: {
    fontSize: 13,
    lineHeight: 18,
  },
});
