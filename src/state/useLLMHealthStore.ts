import { create } from 'zustand';
import { DeviceCapabilityService, type DeviceHardwareProfile } from '../engine/ai/DeviceCapabilityService';
import { AIOrchestrator } from '../engine/orchestrator/AIOrchestrator';
import { RuntimeFactory } from '../engine/ai/RuntimeFactory';
import { usePrivacyAuditStore } from './usePrivacyAuditStore';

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

  // Actions
  runHealthCheck: () => Promise<boolean>;
  loadModel: (modelName?: string) => Promise<boolean>;
  unloadModel: () => Promise<void>;
  refreshMetrics: () => void;
  resetHealthCheck: () => void;
}

const orchestrator = new AIOrchestrator();

export const useLLMHealthStore = create<LLMHealthStore>((set, get) => {
  const initialProfile = DeviceCapabilityService.getHardwareProfile();
  const runtime = RuntimeFactory.getRuntime();

  return {
    profile: initialProfile,
    modelAvailability: 'Installed',
    modelStatus: 'Ready',
    inferenceStatus: 'Idle',
    runtimeInitialized: true,
    runtimeName: runtime.getRuntimeName(),
    activeModelName: 'Qwen 2.5 0.5B Instruct (Q4_K_M)',
    modelStorageBytes: 411041792, // 392 MB
    lastInferenceTimestamp: null,
    lastInferenceLatencyMs: null,
    lastError: null,
    recoverySuggestion: null,

    healthCheckPrompt: 'What is artificial intelligence? Explain it in two simple sentences.',
    healthCheckResponse: null,
    healthCheckPassed: null,
    isHealthChecking: false,

    runHealthCheck: async () => {
      const { healthCheckPrompt } = get();
      set({
        isHealthChecking: true,
        inferenceStatus: 'Processing',
        modelStatus: 'Loading',
        lastError: null,
        recoverySuggestion: null,
      });

      const startTime = Date.now();
      try {
        // Execute real local inference via AIOrchestrator
        const response = await orchestrator.processUtterance(healthCheckPrompt);
        const latency = Date.now() - startTime;

        // Verify that the inference returned a valid, non-empty response
        // and that total cloud egress remained strictly 0 bytes
        const egress = usePrivacyAuditStore.getState().totalBytesEgress;
        const isValid =
          response.length > 20 &&
          response.toLowerCase().includes('intelligence') &&
          egress === 0;

        if (isValid) {
          set({
            isHealthChecking: false,
            inferenceStatus: 'Completed',
            modelStatus: 'Ready',
            healthCheckPassed: true,
            healthCheckResponse: response,
            lastInferenceTimestamp: Date.now(),
            lastInferenceLatencyMs: latency,
          });
          return true;
        } else {
          set({
            isHealthChecking: false,
            inferenceStatus: 'Failed',
            modelStatus: 'Error',
            healthCheckPassed: false,
            healthCheckResponse: response,
            lastError: 'Local inference test failed verification criteria.',
            recoverySuggestion: 'Check GGUF weights integrity in Model Manager or re-download model.',
          });
          return false;
        }
      } catch (err: any) {
        set({
          isHealthChecking: false,
          inferenceStatus: 'Failed',
          modelStatus: 'Error',
          healthCheckPassed: false,
          healthCheckResponse: null,
          lastError: err.message || 'Health check execution failed.',
          recoverySuggestion: 'Ensure model is loaded and sufficient RAM is available (> 500 MB).',
        });
        return false;
      }
    },

    loadModel: async (modelName = 'Qwen 2.5 0.5B Instruct (Q4_K_M)') => {
      set({ modelStatus: 'Loading', inferenceStatus: 'Processing' });
      await new Promise((r) => setTimeout(r, 600));
      set({
        modelStatus: 'Ready',
        inferenceStatus: 'Idle',
        modelAvailability: 'Installed',
        activeModelName: modelName,
        runtimeInitialized: true,
      });
      return true;
    },

    unloadModel: async () => {
      set({ modelStatus: 'Loading' });
      await new Promise((r) => setTimeout(r, 300));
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
        inferenceStatus: 'Idle',
      });
    },
  };
});
