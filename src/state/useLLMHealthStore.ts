import { create } from 'zustand';
import { DeviceCapabilityService, type DeviceHardwareProfile } from '../engine/ai/DeviceCapabilityService';
import { AIOrchestrator } from '../engine/orchestrator/AIOrchestrator';
import { RuntimeFactory } from '../engine/ai/RuntimeFactory';
import { ModelDownloader } from '../engine/ai/ModelDownloader';
import { AvailableModels } from '../constants/ModelCatalog';
import { useInferenceTelemetryStore } from './useInferenceTelemetryStore';
import { useModelStore } from './useModelStore';

export type ModelAvailability = 'Installed' | 'Not Installed';
export type ModelStatus = 'Ready' | 'Loading' | 'Unavailable' | 'Error';
export type InferenceStatus = 'Idle' | 'Processing' | 'Completed' | 'Failed';

interface LLMHealthStore {
  // Device & Runtime Metrics
  profile: DeviceHardwareProfile;
  modelAvailability: ModelAvailability;
  modelStatus: ModelStatus;
  inferenceStatus: InferenceStatus;
  runtimeInitialized: boolean;
  runtimeName: string;
  activeModelName: string;
  modelStorageBytes: number;
  lastInferenceTimestamp: number | null;
  lastInferenceLatencyMs: number | null;
  lastError: string | null;
  recoverySuggestion: string | null;

  // Health Check Test Benchmark
  healthCheckPrompt: string;
  healthCheckResponse: string | null;
  healthCheckPassed: boolean | null;
  isHealthChecking: boolean;
  healthCheckBackend: string | null;
  healthCheckLatencyMs: number | null;
  healthCheckTimeToFirstTokenMs: number | null;
  healthCheckTokensPerSecond: number | null;

  // Actions
  runHealthCheck: () => Promise<boolean>;
  loadModel: (modelName?: string, modelId?: string) => Promise<boolean>;
  unloadModel: () => Promise<void>;
  refreshMetrics: () => void;
  resetHealthCheck: () => void;
}

const orchestrator = AIOrchestrator.getInstance();

export const useLLMHealthStore = create<LLMHealthStore>((set, get) => {
  const initialProfile = DeviceCapabilityService.getHardwareProfile();
  const runtime = RuntimeFactory.getRuntime();

  return {
    profile: initialProfile,
    modelAvailability: 'Not Installed',
    modelStatus: 'Unavailable',
    inferenceStatus: 'Idle',
    runtimeInitialized: false,
    runtimeName: runtime.getRuntimeName(),
    activeModelName: AvailableModels.find((m) => m.isDefault)?.name ?? 'Qwen 3 · 0.6B (INT4 Fast)',
    modelStorageBytes: 0,
    lastInferenceTimestamp: null,
    lastInferenceLatencyMs: null,
    lastError: null,
    recoverySuggestion: null,

    healthCheckPrompt: 'What is artificial intelligence? Explain it in two simple sentences.',
    healthCheckResponse: null,
    healthCheckPassed: null,
    isHealthChecking: false,
    healthCheckBackend: null,
    healthCheckLatencyMs: null,
    healthCheckTimeToFirstTokenMs: null,
    healthCheckTokensPerSecond: null,

    runHealthCheck: async () => {
      const { healthCheckPrompt } = get();
      const inferenceCountBefore = useInferenceTelemetryStore.getState().totalInferenceCount;
      set({
        isHealthChecking: true,
        inferenceStatus: 'Processing',
        modelStatus: 'Loading',
        lastError: null,
        recoverySuggestion: null,
        healthCheckResponse: null,
        healthCheckPassed: null,
        healthCheckBackend: null,
        healthCheckLatencyMs: null,
        healthCheckTimeToFirstTokenMs: null,
        healthCheckTokensPerSecond: null,
      });

      const startTime = Date.now();
      try {
        // Execute real local inference via AIOrchestrator
        const response = await orchestrator.processUtterance(healthCheckPrompt, false, false, undefined, {
          turnSource: 'health_check',
        });
        const telemetry = useInferenceTelemetryStore.getState();
        const measuredInference = telemetry.totalInferenceCount > inferenceCountBefore;
        const latency = measuredInference && telemetry.lastInferenceDurationMs !== null
          ? telemetry.lastInferenceDurationMs
          : Date.now() - startTime;

        // Verify inference output only; network egress is not measured by this app.
        const isError = response.startsWith('Error:');
        const isValid = !isError && response.trim().length > 10;

        if (isValid) {
          const activeModelId = useModelStore.getState().activeModelId;
          const activeCatalogModel = AvailableModels.find((m) => m.id === activeModelId);
          set({
            isHealthChecking: false,
            inferenceStatus: 'Completed',
            modelStatus: 'Ready',
            modelAvailability: 'Installed',
            runtimeInitialized: runtime.isReady(),
            runtimeName: runtime.getRuntimeName(),
            activeModelName: activeCatalogModel?.name ?? get().activeModelName,
            healthCheckPassed: true,
            healthCheckResponse: response,
            lastInferenceTimestamp: Date.now(),
            lastInferenceLatencyMs: latency,
            healthCheckBackend: measuredInference ? telemetry.backendName : null,
            healthCheckLatencyMs: latency,
            healthCheckTimeToFirstTokenMs: measuredInference ? telemetry.lastTtftMs : null,
            healthCheckTokensPerSecond: measuredInference ? telemetry.lastTokensPerSecond : null,
          });
          return true;
        } else {
          set({
            isHealthChecking: false,
            inferenceStatus: 'Failed',
            modelStatus: 'Error',
            runtimeInitialized: runtime.isReady(),
            runtimeName: runtime.getRuntimeName(),
            healthCheckPassed: false,
            healthCheckResponse: response,
            lastError: isError ? response : 'Local inference test failed verification criteria.',
            recoverySuggestion: 'Check model weights integrity in AI model settings or re-download the model.',
            healthCheckBackend: measuredInference ? telemetry.backendName : null,
            healthCheckLatencyMs: latency,
            healthCheckTimeToFirstTokenMs: measuredInference ? telemetry.lastTtftMs : null,
            healthCheckTokensPerSecond: measuredInference ? telemetry.lastTokensPerSecond : null,
          });
          return false;
        }
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err || 'Health check execution failed.');
        set({
          isHealthChecking: false,
          inferenceStatus: 'Failed',
          modelStatus: 'Error',
          healthCheckPassed: false,
          healthCheckResponse: null,
          healthCheckBackend: null,
          healthCheckLatencyMs: null,
          healthCheckTimeToFirstTokenMs: null,
          healthCheckTokensPerSecond: null,
          lastError: errMsg,
          recoverySuggestion: 'Ensure model is loaded and sufficient RAM is available (> 500 MB).',
        });
        return false;
      }
    },

    loadModel: async (
      modelName = AvailableModels.find((m) => m.isDefault)?.name ?? 'Qwen 3 · 0.6B (INT4 Fast)',
      modelId = AvailableModels.find((m) => m.isDefault)?.id ?? 'qwen3-0.6b-litertlm'
    ) => {
      set({ modelStatus: 'Loading', inferenceStatus: 'Processing' });
      try {
        const downloader = new ModelDownloader();
        const modelPath = await downloader.resolveInstalledModelPath(modelId);
        if (!modelPath) {
          set({
            modelAvailability: 'Not Installed',
            modelStatus: 'Unavailable',
            inferenceStatus: 'Idle',
            runtimeInitialized: false,
            lastError: 'The local model has not been downloaded yet.',
            recoverySuggestion: 'Open Settings → AI model and tap Download model.',
          });
          return false;
        }
        const ok = await runtime.initialize(modelPath);
        if (ok) {
          set({
            modelStatus: 'Ready',
            inferenceStatus: 'Idle',
            modelAvailability: 'Installed',
            activeModelName: modelName,
            modelStorageBytes: AvailableModels.find((model) => model.id === modelId)?.fileSizeBytes || 0,
            runtimeInitialized: true,
            runtimeName: runtime.getRuntimeName(),
            lastError: null,
          });
          return true;
        } else {
          const initializationError = runtime.getLastError();
          set({
            modelAvailability: 'Installed',
            modelStatus: 'Error',
            inferenceStatus: 'Failed',
            lastError: initializationError || 'Local AI model could not be initialized from storage.',
            recoverySuggestion: 'Check the model file and free memory, then reload it from AI model settings.',
            runtimeInitialized: false,
          });
          return false;
        }
      } catch (err: unknown) {
        set({
          modelStatus: 'Error',
          inferenceStatus: 'Failed',
          lastError: err instanceof Error ? err.message : String(err || 'Failed to initialize local model runtime.'),
          runtimeInitialized: false,
        });
        return false;
      }
    },

    unloadModel: async () => {
      set({ modelStatus: 'Loading' });
      try {
        const runtimeWithUnload = runtime as { unload?: () => Promise<void> };
        if (typeof runtimeWithUnload.unload === 'function') {
          await runtimeWithUnload.unload();
        }
      } catch (e) {
        console.warn('[useLLMHealthStore] Unload error:', e);
      }
      set({
        modelStatus: 'Unavailable',
        inferenceStatus: 'Idle',
        runtimeInitialized: false,
      });
    },

    refreshMetrics: () => {
      const updatedProfile = DeviceCapabilityService.getHardwareProfile();
      set({ profile: updatedProfile });
    },

    resetHealthCheck: () => {
      set({
        healthCheckPassed: null,
        healthCheckResponse: null,
        healthCheckBackend: null,
        healthCheckLatencyMs: null,
        healthCheckTimeToFirstTokenMs: null,
        healthCheckTokensPerSecond: null,
        inferenceStatus: 'Idle',
      });
    },
  };
});
