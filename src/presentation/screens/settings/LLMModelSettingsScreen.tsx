import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { SettingsScrollView as ScrollView } from './SettingsScrollView';
import { SettingsHeader } from './SettingsHeader';
import { SettingsRow, SettingsSection } from './SettingsList';
import { AppIcon } from '../../components/AppIcon';
import { CustomPopupModal } from '../../components/CustomPopupModal';
import {
  SettingsDownloadProgress,
  SettingsSegmentedControl,
  SettingsStatusBadge,
  type SegmentedOption,
} from './components';
import { isDownloadActive } from '../../../engine/downloads/downloadUtils';
import { getSemanticToneColors } from './themeHelpers';
import { useLLMModelManagement } from '../../../features/settings/hooks/useLLMModelManagement';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme, SettingsTypography, DesignTokens } from '../../../shared/theme';
import { triggerHaptic } from '../../../shared/utils/haptics';
import {
  AvailableModels,
  type ModelInfo,
} from '../../../constants/ModelCatalog';
import { MODEL_STORAGE_LIMIT } from '../../../engine/ai/ModelDownloader';
import { RuntimeFactory } from '../../../engine/ai/RuntimeFactory';
import { Logger } from '../../../engine/diagnostics/Logger';

interface LLMModelSettingsScreenProps {
  onBack: () => void;
}

export const LLMModelSettingsScreen: React.FC<LLMModelSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();

  const {
    lastInferenceLatencyMs,
    healthCheckResponse,
    healthCheckPassed,
    healthCheckLatencyMs,
    healthCheckTokensPerSecond,
    runHealthCheck,
  } = useLLMHealthStore();

  const { activeBackend, backendName, userPreference, setUserPreference } =
    useInferenceTelemetryStore();
  const generationConfig = useSettingsStore((state) => state.config);
  const updateConfig = useSettingsStore((state) => state.updateConfig);

  const {
    activeModelId,
    isModelLoaded,
    isHealthChecking,
    actionLoading,
    installedModels,
    downloadProgress,
    getDownloadJob,
    recommended,
    supportedModels,
    handleDownloadWithLimit,
    confirmReplaceAndDownload,
    handleCancelDownload,
    handlePauseDownload,
    handleResumeDownload,
    handleSelectPrimary,
    handleToggleLoadActive: toggleLoadActiveFromHook,
    handleDeleteModel,
    deleteConfirmModel,
    setDeleteConfirmModel,
    replaceTargetModel,
    setReplaceTargetModel,
  } = useLLMModelManagement();

  const [detailModel, setDetailModel] = useState<ModelInfo | null>(null);
  const [advancedExpanded, setAdvancedExpanded] = useState(false);

  const activeModel =
    AvailableModels.find((item) => item.id === activeModelId) || AvailableModels[0];
  const modelInstalled = !!installedModels[activeModel.id];
  const installedCount = Object.values(installedModels).filter(Boolean).length;

  const activeJob = getDownloadJob(activeModel.id);
  const isDownloading =
    downloadProgress?.modelId === activeModel.id &&
    ['queued', 'downloading', 'verifying', 'installing'].includes(downloadProgress.status);

  const handleToggleLoad = async () => {
    if (!modelInstalled) {
      await handleDownloadWithLimit(activeModel);
    } else {
      await toggleLoadActiveFromHook(activeModel);
    }
  };

  const confirmDelete = async () => {
    if (!deleteConfirmModel) return;
    await handleDeleteModel(deleteConfirmModel);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <SettingsHeader
        title="AI Brain"
        subtitle={`How the assistant thinks · ${installedCount}/${MODEL_STORAGE_LIMIT} downloaded`}
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Unified Active Model Card */}
        <SettingsSection title="Active Model">
          <View
            style={[
              styles.activeCard,
              { backgroundColor: theme.surface, borderColor: theme.cardBorder },
            ]}
          >
            <View style={styles.cardTopRow}>
              <View style={[styles.modelIconBox, { backgroundColor: theme.activeTabBg }]}>
                <AppIcon name="cpu" size={20} color={theme.accentPrimary} />
              </View>
              <View style={styles.cardTitleCol}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  {activeModel.name}
                </Text>
                <Text style={[styles.cardSubtitle, { color: theme.textSecondary }]}>
                  {activeModel.parameterCount} · {activeModel.quantization} · {activeModel.formattedSize}
                </Text>
              </View>
              <SettingsStatusBadge
                label={isModelLoaded ? 'In Memory' : modelInstalled ? 'On Disk' : 'Available'}
                tone={isModelLoaded ? 'secondary' : 'primary'}
              />
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            {activeJob ? (
              <SettingsDownloadProgress
                job={activeJob}
                label={
                  activeJob.status === 'paused'
                    ? 'Download paused'
                    : activeJob.status === 'verifying'
                    ? 'Verifying download'
                    : activeJob.status === 'failed'
                    ? 'Download failed'
                    : 'Downloading model'
                }
                style={styles.activeDownload}
                onPause={() => handlePauseDownload(activeModel.id)}
                onResume={() => handleResumeDownload(activeModel.id)}
                onCancel={() => handleCancelDownload(activeModel.id)}
                onRetry={() => handleDownloadWithLimit(activeModel)}
              />
            ) : null}

            <View style={styles.cardStatsRow}>
              <View style={styles.statCol}>
                <Text style={[styles.statLabel, { color: theme.textMuted }]}>Hardware Delegate</Text>
                <Text style={[styles.statValue, { color: theme.accentPrimary }]}>
                  {activeBackend === 'GPU'
                    ? 'OpenCL GPU'
                    : activeBackend === 'NPU'
                    ? 'Hexagon NPU'
                    : 'ARM NEON CPU'}
                </Text>
              </View>
              <View style={[styles.statCol, { alignItems: 'flex-end' }]}>
                <Text style={[styles.statLabel, { color: theme.textMuted }]}>Inference Speed</Text>
                <Text style={[styles.statValue, { color: theme.textSecondary }]}>
                  {lastInferenceLatencyMs ? `${lastInferenceLatencyMs} ms` : 'Ready'}
                </Text>
              </View>
            </View>

            {/* Quick Action Buttons */}
            <View style={styles.actionBtnRow}>
              <TouchableOpacity
                onPress={handleToggleLoad}
                disabled={actionLoading || isDownloading}
                style={[
                  styles.actionButton,
                  {
                    backgroundColor: isModelLoaded
                      ? getSemanticToneColors(theme, 'danger').background
                      : theme.accentPrimary,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={isModelLoaded ? 'Unload model from RAM' : modelInstalled ? 'Load Model' : 'Download and Load Model'}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                {actionLoading ? (
                  <ActivityIndicator
                    size="small"
                    color={isModelLoaded ? theme.accentDanger : theme.primaryActionText}
                  />
                ) : (
                  <Text
                    style={[
                      styles.actionButtonText,
                      { color: isModelLoaded ? theme.accentDanger : theme.primaryActionText },
                    ]}
                  >
                    {isModelLoaded ? 'Unload from RAM' : modelInstalled ? 'Load Model' : 'Download & Load'}
                  </Text>
                )}
              </TouchableOpacity>

              {isModelLoaded ? (
                <TouchableOpacity
                  onPress={runHealthCheck}
                  disabled={isHealthChecking}
                  style={[
                    styles.testButton,
                    { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Run model benchmark health check"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  {isHealthChecking ? (
                    <ActivityIndicator size="small" color={theme.accentPrimary} />
                  ) : (
                    <Text style={[styles.testButtonText, { color: theme.textPrimary }]}>
                      Test Speed
                    </Text>
                  )}
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Health Test Result Banner */}
            {healthCheckResponse ? (
              <View
                style={[
                  styles.testResultBox,
                  {
                    backgroundColor: getSemanticToneColors(
                      theme,
                      healthCheckPassed ? 'secondary' : 'danger'
                    ).background,
                    borderColor: healthCheckPassed ? theme.accentSecondary : theme.accentDanger,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.testResultTitle,
                    { color: healthCheckPassed ? theme.accentSecondary : theme.accentDanger },
                  ]}
                >
                  {healthCheckPassed ? '✓ Health Check Passed' : '⚠ Health Issue'}
                </Text>
                <Text style={[styles.testResultDetails, { color: theme.textSecondary }]}>
                  {healthCheckLatencyMs ? `Latency: ${healthCheckLatencyMs}ms · ` : ''}
                  {healthCheckTokensPerSecond ? `${healthCheckTokensPerSecond} tokens/sec · ` : ''}
                  {healthCheckResponse}
                </Text>
              </View>
            ) : null}

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            {/* Collapsible Advanced Tuning inside Active Model Card */}
            <TouchableOpacity
              onPress={() => {
                triggerHaptic('selection');
                setAdvancedExpanded((prev) => !prev);
              }}
              style={styles.advancedToggleRow}
              accessibilityRole="button"
              accessibilityState={{ expanded: advancedExpanded }}
              accessibilityLabel="Advanced Tuning"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.advancedToggleTitle, { color: theme.textPrimary }]}>
                Advanced Tuning
              </Text>
              <Text style={[styles.advancedToggleHint, { color: theme.textSecondary }]}>
                {advancedExpanded ? 'Hide ▲' : 'Show ▼'}
              </Text>
            </TouchableOpacity>

            {advancedExpanded ? (
              <View style={styles.advancedBody}>
                <View style={styles.advancedBlock}>
                  <View style={styles.delegateHeader}>
                    <Text style={[styles.delegateTitle, { color: theme.textPrimary }]}>
                      Hardware Mode
                    </Text>
                    <Text style={[styles.delegateActive, { color: theme.accentPrimary }]}>
                      Active: {backendName}
                    </Text>
                  </View>
                  <SettingsSegmentedControl
                    options={
                      [
                        { value: 'AUTO', label: 'Auto' },
                        { value: 'GPU', label: 'GPU' },
                        { value: 'NPU', label: 'NPU' },
                        { value: 'CPU', label: 'CPU' },
                      ] as readonly SegmentedOption<'AUTO' | 'GPU' | 'NPU' | 'CPU'>[]
                    }
                    value={userPreference}
                    onChange={(pref) => {
                      setUserPreference(pref);
                      void RuntimeFactory.getRuntime().unload?.().catch((err: unknown) => {
                        Logger.debug('LLMModelSettingsScreen', 'Runtime unload on preference change threw', {
                          error: err instanceof Error ? err.message : String(err),
                        });
                      });
                    }}
                  />
                </View>

                <View style={styles.advancedBlock}>
                  <View style={styles.delegateHeader}>
                    <Text style={[styles.delegateTitle, { color: theme.textPrimary }]}>
                      Reasoning Mode
                    </Text>
                    <Text style={[styles.delegateActive, { color: theme.textSecondary }]}>
                      {generationConfig.reasoningMode}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.segmentedContainer,
                      { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
                    ]}
                  >
                    {(['AUTO', 'ON', 'OFF'] as const).map((mode) => {
                      const isSelected = generationConfig.reasoningMode === mode;
                      return (
                        <TouchableOpacity
                          key={mode}
                          onPress={() => updateConfig({ reasoningMode: mode })}
                          style={[
                            styles.segmentedButton,
                            isSelected && [
                              styles.segmentedButtonActive,
                              { backgroundColor: theme.accentPrimary },
                            ],
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel={`Reasoning mode ${mode}`}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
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

                <View style={styles.advancedStepperRow}>
                  <Text style={[styles.delegateTitle, { color: theme.textPrimary }]}>
                    Creativity (Temperature)
                  </Text>
                  <View style={styles.stepperRow}>
                    <TouchableOpacity
                      onPress={() =>
                        updateConfig({
                          temperature: Math.max(0, Number((generationConfig.temperature - 0.1).toFixed(1))),
                        })
                      }
                      style={[styles.stepperBtn, { backgroundColor: theme.chipBg }]}
                      accessibilityRole="button"
                      accessibilityLabel="Decrease creativity temperature"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={[styles.stepperBtnText, { color: theme.textPrimary }]}>−</Text>
                    </TouchableOpacity>
                    <Text style={[styles.stepperVal, { color: theme.textPrimary }]}>
                      {generationConfig.temperature.toFixed(1)}
                    </Text>
                    <TouchableOpacity
                      onPress={() =>
                        updateConfig({
                          temperature: Math.min(2, Number((generationConfig.temperature + 0.1).toFixed(1))),
                        })
                      }
                      style={[styles.stepperBtn, { backgroundColor: theme.chipBg }]}
                      accessibilityRole="button"
                      accessibilityLabel="Increase creativity temperature"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={[styles.stepperBtnText, { color: theme.textPrimary }]}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.advancedStepperRow}>
                  <Text style={[styles.delegateTitle, { color: theme.textPrimary }]}>
                    Max Reply Tokens
                  </Text>
                  <View style={styles.stepperRow}>
                    <TouchableOpacity
                      onPress={() =>
                        updateConfig({
                          maxTokens: Math.max(64, generationConfig.maxTokens - 64),
                        })
                      }
                      style={[styles.stepperBtn, { backgroundColor: theme.chipBg }]}
                      accessibilityRole="button"
                      accessibilityLabel="Decrease maximum reply tokens"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={[styles.stepperBtnText, { color: theme.textPrimary }]}>−</Text>
                    </TouchableOpacity>
                    <Text style={[styles.stepperVal, { color: theme.textPrimary }]}>
                      {generationConfig.maxTokens}
                    </Text>
                    <TouchableOpacity
                      onPress={() =>
                        updateConfig({
                          maxTokens: Math.min(2048, generationConfig.maxTokens + 64),
                        })
                      }
                      style={[styles.stepperBtn, { backgroundColor: theme.chipBg }]}
                      accessibilityRole="button"
                      accessibilityLabel="Increase maximum reply tokens"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={[styles.stepperBtnText, { color: theme.textPrimary }]}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        </SettingsSection>

        {/* Available On-Device Models */}
        <SettingsSection title={`Available Models (${supportedModels.length})`}>
          {supportedModels.map((model, idx) => {
            const isCurrent = model.id === activeModelId;
            const isInstalled = !!installedModels[model.id];
            const isRecommended = model.id === recommended.model.id;
            const job = getDownloadJob(model.id);
            const jobActive = job ? isDownloadActive(job.status) || job.status === 'paused' : false;

            return (
              <SettingsRow
                key={model.id}
                icon="cpu"
                title={model.name}
                description={`${model.formattedSize} · ${model.parameterCount}`}
                onPress={() => {
                  triggerHaptic('selection');
                  setDetailModel(model);
                }}
                value={
                  isCurrent
                    ? 'Primary ✓'
                    : isInstalled
                    ? 'Downloaded'
                    : isRecommended
                    ? 'Recommended'
                    : undefined
                }
                right={
                  jobActive ? (
                    <SettingsStatusBadge
                      label={
                        job?.status === 'paused'
                          ? 'Paused'
                          : job?.status === 'verifying'
                          ? 'Verifying'
                          : 'Downloading'
                      }
                      tone="neutral"
                      showDot
                    />
                  ) : !isCurrent ? (
                    <TouchableOpacity
                      onPress={() => {
                        if (isInstalled) {
                          void handleSelectPrimary(model);
                        } else {
                          void handleDownloadWithLimit(model);
                        }
                      }}
                      style={[
                        styles.actionPill,
                        { backgroundColor: isInstalled ? theme.accentPrimary : theme.chipBg },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={isInstalled ? `Set ${model.name} as primary` : `Download ${model.name}`}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text
                        style={[
                          styles.actionPillText,
                          { color: isInstalled ? theme.primaryActionText : theme.accentPrimary },
                        ]}
                      >
                        {isInstalled ? 'Set Primary' : 'Download'}
                      </Text>
                    </TouchableOpacity>
                  ) : isInstalled && !isModelLoaded ? (
                    <TouchableOpacity
                      onPress={() => setDeleteConfirmModel(model)}
                      style={styles.deleteBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${model.name}`}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <AppIcon name="trash" size={16} color={theme.accentDanger} />
                    </TouchableOpacity>
                  ) : undefined
                }
                footer={
                  job ? (
                    <SettingsDownloadProgress
                      job={job}
                      onPause={() => handlePauseDownload(model.id)}
                      onResume={() => handleResumeDownload(model.id)}
                      onCancel={() => handleCancelDownload(model.id)}
                      onRetry={() => handleDownloadWithLimit(model)}
                    />
                  ) : undefined
                }
                last={idx === supportedModels.length - 1}
              />
            );
          })}
        </SettingsSection>
      </ScrollView>

      {/* Model Details Popup */}
      <CustomPopupModal
        visible={!!detailModel}
        title={detailModel?.name ?? ''}
        message={detailModel?.description}
        icon="cpu"
        iconColor={theme.accentPrimary}
        onDismiss={() => setDetailModel(null)}
        actions={(() => {
          if (!detailModel) return [];
          const isInstalled = !!installedModels[detailModel.id];
          const isCurrent = detailModel.id === activeModelId;
          const job = getDownloadJob(detailModel.id);
          const jobActive = job ? isDownloadActive(job.status) || job.status === 'paused' : false;
          const actions: Array<{
            text: string;
            onPress: () => void;
            style?: 'default' | 'cancel' | 'destructive' | 'primary';
          }> = [
            {
              text: 'Close',
              style: 'cancel',
              onPress: () => setDetailModel(null),
            },
          ];

          if (isInstalled && !isCurrent) {
            actions.push({
              text: 'Set Primary',
              style: 'primary',
              onPress: () => {
                const target = detailModel;
                setDetailModel(null);
                void handleSelectPrimary(target);
              },
            });
          } else if (!isInstalled && !jobActive) {
            actions.push({
              text: `Download (${detailModel.formattedSize})`,
              style: 'primary',
              onPress: () => {
                const target = detailModel;
                setDetailModel(null);
                void handleDownloadWithLimit(target);
              },
            });
          }
          return actions;
        })()}
      >
        {detailModel ? (
          <View style={styles.detailContent}>
            <View
              style={[
                styles.bestForBox,
                { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.bestForLabel, { color: theme.accentPrimary }]}>
                Best works for
              </Text>
              <Text style={[styles.bestForText, { color: theme.textPrimary }]}>
                {detailModel.bestFor}
              </Text>
            </View>

            <View style={styles.specGrid}>
              <View
                style={[
                  styles.specChip,
                  { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
                ]}
              >
                <Text style={[styles.specLabel, { color: theme.textMuted }]}>Size</Text>
                <Text style={[styles.specValue, { color: theme.textPrimary }]}>
                  {detailModel.formattedSize}
                </Text>
              </View>
              <View
                style={[
                  styles.specChip,
                  { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
                ]}
              >
                <Text style={[styles.specLabel, { color: theme.textMuted }]}>Parameters</Text>
                <Text style={[styles.specValue, { color: theme.textPrimary }]}>
                  {detailModel.parameterCount}
                </Text>
              </View>
              <View
                style={[
                  styles.specChip,
                  { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
                ]}
              >
                <Text style={[styles.specLabel, { color: theme.textMuted }]}>Min RAM</Text>
                <Text style={[styles.specValue, { color: theme.textPrimary }]}>
                  {(detailModel.minRamRequirementMb / 1000).toFixed(1)} GB
                </Text>
              </View>
              <View
                style={[
                  styles.specChip,
                  { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
                ]}
              >
                <Text style={[styles.specLabel, { color: theme.textMuted }]}>Context</Text>
                <Text style={[styles.specValue, { color: theme.textPrimary }]}>
                  {detailModel.contextWindow}
                </Text>
              </View>
            </View>
          </View>
        ) : null}
      </CustomPopupModal>

      {/* Popups and Modals */}
      <CustomPopupModal
        visible={!!deleteConfirmModel}
        title="Remove Model File?"
        message={
          deleteConfirmModel
            ? `Delete ${deleteConfirmModel.name} (${deleteConfirmModel.formattedSize}) from device storage?`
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
            onPress: confirmDelete,
          },
        ]}
      />

      <CustomPopupModal
        visible={!!replaceTargetModel}
        title={`Storage Limit (${MODEL_STORAGE_LIMIT} models)`}
        message="Select an existing model to remove before downloading:"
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
        {replaceTargetModel?.installed.map((item) => (
          <TouchableOpacity
            key={item.id}
            style={[
              styles.replaceCard,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
            ]}
            onPress={() => confirmReplaceAndDownload(item, replaceTargetModel.target)}
            accessibilityRole="button"
            accessibilityLabel={`Replace ${item.name} with ${replaceTargetModel.target.name}`}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.replaceTitle, { color: theme.textPrimary }]}>{item.name}</Text>
              <Text style={[styles.replaceMeta, { color: theme.textMuted }]}>
                {item.formattedSize}
              </Text>
            </View>
            <Text style={[styles.replaceBtn, { color: theme.accentDanger }]}>Replace</Text>
          </TouchableOpacity>
        ))}
      </CustomPopupModal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: DesignTokens.spacing.md,
    paddingBottom: 110,
  },
  activeCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 6,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modelIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  cardTitleCol: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  cardSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    marginVertical: 10,
  },
  activeDownload: {
    marginTop: 10,
  },
  cardStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statCol: {
    flex: 1,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  statValue: {
    fontSize: 12,
    fontWeight: '600',
  },
  actionBtnRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  testButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  testResultBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  testResultTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  testResultDetails: {
    fontSize: 11,
    lineHeight: 16,
  },
  delegateCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 6,
  },
  delegateHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  delegateTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  delegateActive: {
    fontSize: 12,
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
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentedButtonText: {
    ...SettingsTypography.segmentedText,
  },
  actionPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  actionPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  deleteBtn: {
    padding: 6,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepperBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: {
    fontSize: 16,
    fontWeight: '700',
  },
  stepperVal: {
    fontSize: 13,
    fontWeight: '700',
    minWidth: 32,
    textAlign: 'center',
  },
  replaceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginVertical: 4,
  },
  replaceTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  replaceMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  replaceBtn: {
    fontSize: 12,
    fontWeight: '700',
  },
  detailContent: {
    gap: 12,
    marginBottom: 14,
  },
  bestForBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  bestForLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  bestForText: {
    fontSize: 13,
    lineHeight: 18,
  },
  specGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  specChip: {
    width: '48%',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  specLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  specValue: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  advancedToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  advancedToggleTitle: {
    ...SettingsTypography.rowTitle,
    fontSize: 14,
  },
  advancedToggleHint: {
    ...SettingsTypography.rowSubtitle,
    fontSize: 12,
  },
  advancedBody: {
    marginTop: 12,
    gap: 14,
  },
  advancedBlock: {
    gap: 6,
  },
  advancedStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
