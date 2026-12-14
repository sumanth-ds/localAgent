import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../../shared/theme';
import { useLLMModelManagement } from '../../features/settings/hooks/useLLMModelManagement';
import { useLLMHealthStore } from '../../state/useLLMHealthStore';
import { AIOrchestrator } from '../../engine/orchestrator/AIOrchestrator';
import type { ModelInfo } from '../../constants/ModelCatalog';

export interface OnboardingModelStepProps {
  onReadyChange: (ready: boolean) => void;
}

export const OnboardingModelStep: React.FC<OnboardingModelStepProps> = ({ onReadyChange }) => {
  const theme = useTheme();
  const loadModel = useLLMHealthStore((s) => s.loadModel);
  const {
    supportedModels,
    recommended,
    installedModels,
    activeModelId,
    isModelLoaded,
    getDownloadJob,
    handleDownloadWithLimit,
    handleCancelDownload,
    handleSelectPrimary,
    downloadError,
  } = useLLMModelManagement();

  const [selectedId, setSelectedId] = useState<string>(
    () => activeModelId || recommended?.model?.id || supportedModels[0]?.id || ''
  );
  const [testPrompt, setTestPrompt] = useState('Say hello in one short sentence.');
  const [isTesting, setIsTesting] = useState(false);
  const [testResponse, setTestResponse] = useState<string | null>(null);
  const [testLatencyMs, setTestLatencyMs] = useState<number | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const hasInstalledModel = useMemo(
    () => Object.values(installedModels).some(Boolean),
    [installedModels]
  );

  useEffect(() => {
    onReadyChange(hasInstalledModel);
  }, [hasInstalledModel, onReadyChange]);

  useEffect(() => {
    if (!selectedId && (recommended?.model?.id || supportedModels[0]?.id)) {
      setSelectedId(recommended?.model?.id || supportedModels[0].id);
    }
  }, [selectedId, recommended, supportedModels]);

  const activeInstalledModel: ModelInfo | undefined = useMemo(() => {
    const selected = supportedModels.find((m) => m.id === selectedId);
    if (selected && installedModels[selected.id]) return selected;
    const active = supportedModels.find((m) => m.id === activeModelId && installedModels[m.id]);
    if (active) return active;
    return supportedModels.find((m) => installedModels[m.id]);
  }, [supportedModels, selectedId, installedModels, activeModelId]);

  const handleRunTestMessage = async () => {
    const trimmed = testPrompt.trim();
    if (!trimmed || !activeInstalledModel || isTesting) return;

    setIsTesting(true);
    setTestError(null);
    setTestResponse(null);
    setTestLatencyMs(null);

    const startTime = Date.now();
    try {
      if (!isModelLoaded || activeModelId !== activeInstalledModel.id) {
        await handleSelectPrimary(activeInstalledModel);
        const loaded = await loadModel(activeInstalledModel.name, activeInstalledModel.id);
        if (!loaded) {
          throw new Error('Could not load the selected model on this device.');
        }
      }

      const reply = await AIOrchestrator.getInstance().processUtterance(
        trimmed,
        false,
        false,
        undefined,
        { turnSource: 'health_check' }
      );
      setTestResponse(reply);
      setTestLatencyMs(Date.now() - startTime);
    } catch (err: unknown) {
      setTestError(err instanceof Error ? err.message : 'Test inference failed.');
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <View style={styles.stepContainer}>
      <Text style={[styles.badge, { color: theme.accentPrimary }]}>STEP 4 OF 6</Text>
      <Text style={[styles.title, { color: theme.textPrimary }]}>Download AI Model (Required)</Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>
        Choose any compatible on-device AI model to download, then test it with your own message below.
      </Text>

      <View style={styles.list}>
        {supportedModels.map((model) => {
          const isInstalled = Boolean(installedModels[model.id]);
          const isSelected = selectedId === model.id;
          const isActive = activeModelId === model.id;
          const isRecommended = recommended?.model?.id === model.id;
          const job = getDownloadJob(model.id);
          const isBusy =
            job?.status === 'downloading' ||
            job?.status === 'verifying' ||
            job?.status === 'queued';
          const pct =
            job && job.totalBytes > 0
              ? Math.min(99, Math.round((job.bytesDownloaded / job.totalBytes) * 100))
              : 0;

          return (
            <TouchableOpacity
              key={model.id}
              activeOpacity={0.85}
              onPress={() => setSelectedId(model.id)}
              accessibilityRole="button"
              accessibilityLabel={`Select ${model.name}`}
              style={[
                styles.card,
                {
                  backgroundColor: theme.glassBg,
                  borderColor: isSelected ? theme.accentPrimary : theme.glassBorder,
                },
              ]}
            >
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary, flex: 1 }]}>
                  {model.name}
                </Text>
                {isInstalled ? (
                  <View style={[styles.pill, { borderColor: theme.accentSecondary }]}>
                    <Text style={[styles.pillText, { color: theme.accentSecondary }]}>
                      {isActive ? 'Active' : 'Installed'}
                    </Text>
                  </View>
                ) : isRecommended ? (
                  <View style={[styles.pill, { borderColor: theme.accentPrimary }]}>
                    <Text style={[styles.pillText, { color: theme.accentPrimary }]}>
                      Recommended
                    </Text>
                  </View>
                ) : null}
              </View>

              <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                {model.formattedSize} • {model.preferredHardware} • {model.description}
              </Text>

              {isBusy ? (
                <View style={styles.progressWrap}>
                  <View style={[styles.progressTrack, { backgroundColor: theme.surfaceElevated }]}>
                    <View
                      style={[
                        styles.progressFill,
                        { backgroundColor: theme.accentPrimary, width: `${pct}%` },
                      ]}
                    />
                  </View>
                  <View style={styles.progressRow}>
                    <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                      {job?.status === 'verifying' ? 'Verifying model...' : `Downloading... ${pct}%`}
                    </Text>
                    <TouchableOpacity
                      onPress={() => void handleCancelDownload(model.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Cancel ${model.name} download`}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                      <Text style={[styles.cancelText, { color: theme.accentWarning }]}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : isInstalled ? (
                !isActive ? (
                  <TouchableOpacity
                    style={[styles.actionButton, { backgroundColor: theme.surfaceElevated }]}
                    onPress={() => void handleSelectPrimary(model)}
                    accessibilityRole="button"
                    accessibilityLabel={`Use ${model.name}`}
                  >
                    <Text style={[styles.actionButtonText, { color: theme.textPrimary }]}>
                      Use This Model
                    </Text>
                  </TouchableOpacity>
                ) : null
              ) : (
                <TouchableOpacity
                  style={[styles.actionButton, { backgroundColor: theme.accentPrimary }]}
                  onPress={() => {
                    setSelectedId(model.id);
                    void handleDownloadWithLimit(model);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Download ${model.name}`}
                >
                  <Text style={[styles.actionButtonText, { color: theme.primaryActionText }]}>
                    {job?.status === 'failed' ? 'Retry Download' : 'Download Model'}
                  </Text>
                </TouchableOpacity>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {downloadError ? (
        <Text style={[styles.errorText, { color: theme.accentWarning }]}>{downloadError}</Text>
      ) : null}

      {activeInstalledModel ? (
        <View
          style={[
            styles.card,
            styles.testCard,
            { backgroundColor: theme.glassBg, borderColor: theme.glassBorder },
          ]}
        >
          <Text style={[styles.cardTitle, { color: theme.accentSecondary }]}>
            Test {activeInstalledModel.name}
          </Text>
          <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
            Enter any message below to verify your downloaded model responds locally.
          </Text>
          <TextInput
            value={testPrompt}
            onChangeText={setTestPrompt}
            placeholder="Enter a test message..."
            placeholderTextColor={theme.textMuted}
            multiline
            style={[
              styles.input,
              {
                backgroundColor: theme.inputBg,
                borderColor: theme.inputBorder,
                color: theme.textPrimary,
              },
            ]}
          />
          <TouchableOpacity
            style={[
              styles.actionButton,
              {
                backgroundColor: testPrompt.trim() ? theme.accentPrimary : theme.surfaceElevated,
              },
            ]}
            disabled={!testPrompt.trim() || isTesting}
            onPress={() => void handleRunTestMessage()}
            accessibilityRole="button"
            accessibilityLabel="Test Downloaded Model"
          >
            {isTesting ? (
              <ActivityIndicator size="small" color={theme.primaryActionText} />
            ) : (
              <Text
                style={[
                  styles.actionButtonText,
                  {
                    color: testPrompt.trim() ? theme.primaryActionText : theme.textMuted,
                  },
                ]}
              >
                Send Test Message
              </Text>
            )}
          </TouchableOpacity>

          {testResponse ? (
            <View
              style={[
                styles.responseBox,
                { backgroundColor: theme.surfaceElevated, borderColor: theme.glassBorder },
              ]}
            >
              <Text style={[styles.responseMeta, { color: theme.accentSecondary }]}>
                Response {testLatencyMs !== null ? `(${testLatencyMs} ms)` : ''}
              </Text>
              <Text style={[styles.cardSub, { color: theme.textPrimary }]}>{testResponse}</Text>
            </View>
          ) : null}

          {testError ? (
            <Text style={[styles.errorText, { color: theme.accentWarning }]}>{testError}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  stepContainer: {
    marginTop: 6,
  },
  badge: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  title: {
    fontSize: 25,
    fontWeight: '900',
    marginBottom: 10,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 20,
  },
  list: {
    gap: 12,
  },
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  cardSub: {
    fontSize: 13,
    lineHeight: 18,
  },
  pill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  progressWrap: {
    gap: 6,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    borderRadius: 4,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cancelText: {
    fontSize: 12,
    fontWeight: '700',
  },
  actionButton: {
    minHeight: 48,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  actionButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  testCard: {
    marginTop: 16,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    minHeight: 56,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  responseBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 4,
  },
  responseMeta: {
    fontSize: 12,
    fontWeight: '700',
  },
  errorText: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '600',
  },
});
