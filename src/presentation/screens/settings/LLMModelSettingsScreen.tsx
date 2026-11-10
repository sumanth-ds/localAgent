import React from 'react';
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
import { useLLMModelManagement } from '../../../features/settings/hooks/useLLMModelManagement';
import { useLLMHealthStore } from '../../../state/useLLMHealthStore';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useTheme, SettingsTypography, DesignTokens } from '../../../constants/DesignTokens';
import {
  AvailableModels,
  type ModelInfo,
} from '../../../constants/ModelCatalog';
import { MODEL_STORAGE_LIMIT } from '../../../engine/ai/ModelDownloader';
import { RuntimeFactory } from '../../../engine/ai/RuntimeFactory';

interface LLMModelSettingsScreenProps {
  onBack: () => void;
}

export const LLMModelSettingsScreen: React.FC<LLMModelSettingsScreenProps> = ({ onBack }) => {
  const theme = useTheme();

  const {
    modelStatus,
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
    downloadError,
    recommended,
    supportedModels,
    handleDownloadWithLimit,
    confirmReplaceAndDownload,
    handleCancelDownload,
    handleSelectPrimary,
    handleToggleLoadActive: toggleLoadActiveFromHook,
    handleDeleteModel,
    deleteConfirmModel,
    setDeleteConfirmModel,
    replaceTargetModel,
    setReplaceTargetModel,
  } = useLLMModelManagement();

  const activeModel =
    AvailableModels.find((item) => item.id === activeModelId) || AvailableModels[0];
  const modelInstalled = !!installedModels[activeModel.id];
  const installedCount = Object.values(installedModels).filter(Boolean).length;

  const isDownloading =
    downloadProgress?.modelId === activeModel.id &&
    ['downloading', 'verifying'].includes(downloadProgress.status);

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
        title="AI Models"
        subtitle={`On-device LLM inference · ${installedCount}/${MODEL_STORAGE_LIMIT} downloaded`}
        onBack={onBack}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Active Model & Hardware Status Card */}
        <SettingsSection>
          <View
            style={[
              styles.activeCard,
              { backgroundColor: theme.surface, borderColor: theme.cardBorder },
            ]}
          >
            <View style={styles.cardTopRow}>
              <View style={[styles.modelIconBox, { backgroundColor: '#3B82F6' }]}>
                <AppIcon name="cpu" size={20} color="#FFFFFF" />
              </View>
              <View style={styles.cardTitleCol}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  {activeModel.name}
                </Text>
                <Text style={[styles.cardSubtitle, { color: theme.textSecondary }]}>
                  {activeModel.parameterCount} · {activeModel.quantization} · {activeModel.formattedSize}
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: isModelLoaded
                      ? theme.isDark ? 'rgba(16, 185, 129, 0.15)' : '#DCFCE7'
                      : theme.isDark ? 'rgba(59, 130, 246, 0.15)' : '#DBEAFE',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    { color: isModelLoaded ? '#10B981' : '#3B82F6' },
                  ]}
                >
                  {isModelLoaded ? 'In Memory' : modelInstalled ? 'On Disk' : 'Available'}
                </Text>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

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
                disabled={actionLoading}
                style={[
                  styles.actionButton,
                  {
                    backgroundColor: isModelLoaded ? 'rgba(239, 68, 68, 0.12)' : theme.accentPrimary,
                  },
                ]}
              >
                {actionLoading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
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
                    backgroundColor: healthCheckPassed
                      ? theme.isDark ? 'rgba(16, 185, 129, 0.1)' : '#F0FDF4'
                      : theme.isDark ? 'rgba(239, 68, 68, 0.1)' : '#FEF2F2',
                    borderColor: healthCheckPassed ? '#10B981' : '#EF4444',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.testResultTitle,
                    { color: healthCheckPassed ? '#10B981' : '#EF4444' },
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
          </View>
        </SettingsSection>

        {/* Hardware Acceleration Target */}
        <SettingsSection title="Hardware Acceleration Delegate">
          <View
            style={[
              styles.delegateCard,
              { backgroundColor: theme.surface, borderColor: theme.cardBorder },
            ]}
          >
            <View style={styles.delegateHeader}>
              <Text style={[styles.delegateTitle, { color: theme.textPrimary }]}>
                Inference Target
              </Text>
              <Text style={[styles.delegateActive, { color: theme.accentPrimary }]}>
                Active: {backendName}
              </Text>
            </View>
            <View
              style={[
                styles.segmentedContainer,
                { backgroundColor: theme.chipBg, borderColor: theme.chipBorder },
              ]}
            >
              {(['AUTO', 'GPU', 'NPU', 'CPU'] as const).map((pref) => {
                const isSelected = userPreference === pref;
                return (
                  <TouchableOpacity
                    key={pref}
                    onPress={() => {
                      setUserPreference(pref);
                      void RuntimeFactory.getRuntime().unload?.().catch(() => {});
                    }}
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

        {/* Available On-Device Models */}
        <SettingsSection title={`Available Models (${supportedModels.length})`}>
          {supportedModels.map((model, idx) => {
            const isCurrent = model.id === activeModelId;
            const isInstalled = !!installedModels[model.id];
            const isRecommended = model.id === recommended.model.id;

            return (
              <SettingsRow
                key={model.id}
                icon="cpu"
                title={model.name}
                description={`${model.formattedSize} · ${model.hardwareTag} · ${model.parameterCount}`}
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
                  !isCurrent ? (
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
                    >
                      <AppIcon name="trash" size={16} color={theme.accentDanger} />
                    </TouchableOpacity>
                  ) : undefined
                }
                last={idx === supportedModels.length - 1}
              />
            );
          })}
        </SettingsSection>

        {/* Generation Response Tuning */}
        <SettingsSection title="Response Tuning">
          <SettingsRow
            icon="zap"
            title="Reasoning Mode"
            value={generationConfig.reasoningMode}
            footer={
              <View
                style={[
                  styles.segmentedContainer,
                  { backgroundColor: theme.chipBg, borderColor: theme.chipBorder, marginTop: 8 },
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
            }
          />

          <SettingsRow
            icon="sliders"
            title="Creativity (Temperature)"
            value={generationConfig.temperature.toFixed(1)}
            right={
              <View style={styles.stepperRow}>
                <TouchableOpacity
                  onPress={() =>
                    updateConfig({
                      temperature: Math.max(0, Number((generationConfig.temperature - 0.1).toFixed(1))),
                    })
                  }
                  style={[styles.stepperBtn, { backgroundColor: theme.chipBg }]}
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
                >
                  <Text style={[styles.stepperBtnText, { color: theme.textPrimary }]}>+</Text>
                </TouchableOpacity>
              </View>
            }
          />

          <SettingsRow
            icon="file-text"
            title="Max Reply Tokens"
            value={`${generationConfig.maxTokens}`}
            right={
              <View style={styles.stepperRow}>
                <TouchableOpacity
                  onPress={() =>
                    updateConfig({
                      maxTokens: Math.max(64, generationConfig.maxTokens - 64),
                    })
                  }
                  style={[styles.stepperBtn, { backgroundColor: theme.chipBg }]}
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
                >
                  <Text style={[styles.stepperBtnText, { color: theme.textPrimary }]}>+</Text>
                </TouchableOpacity>
              </View>
            }
            last
          />
        </SettingsSection>
      </ScrollView>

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
    shadowColor: '#000',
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
});
