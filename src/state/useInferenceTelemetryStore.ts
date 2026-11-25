import { create } from 'zustand';
import type { HardwareAccelerationType } from '../engine/ai/HardwareAccelerationDetector';
import { calculatePercentile } from '../engine/ai/LatencyMetrics';

export interface BackendBenchmarkRecord {
  backend: HardwareAccelerationType;
  name: string;
  isStable: boolean;
  tokensPerSecond: number;
  timeToFirstTokenMs: number;
  totalDurationMs: number;
  tokensGenerated: number;
  error?: string;
  timestamp: number;
  modelId?: string;
  quantization?: string;
  deviceName?: string;
  backendName?: string;
  requestedGpuLayers?: number;
  actualGpuLayers?: number | null;
  contextLength?: number;
  batchSize?: number;
  uBatchSize?: number;
  loadTimeMs?: number;
  thermalBefore?: string;
  thermalAfter?: string;
}

interface InferenceTelemetryStore {
  activeBackend: HardwareAccelerationType;
  backendName: string;
  userPreference: 'AUTO' | 'GPU' | 'NPU' | 'CPU';
  lastTtftMs: number | null;
  lastTokensPerSecond: number | null;
  lastInferenceDurationMs: number | null;
  recentAgentTurnDurationsMs: number[];
  agentTurnP50Ms: number | null;
  agentTurnP95Ms: number | null;
  agentTurnCount: number;
  totalTokensGenerated: number;
  totalInferenceCount: number;
  successfulInferenceCount: number;
  failureCount: number;
  fallbackCount: number;
  lastFallbackReason: string | null;
  benchmarks: Record<string, BackendBenchmarkRecord>;
  benchmarkModelId: string | null;
  fastestBenchmarkedBackend: HardwareAccelerationType | null;
  isBenchmarking: boolean;

  setUserPreference: (preference: 'AUTO' | 'GPU' | 'NPU' | 'CPU') => void;
  setActiveBackend: (backend: HardwareAccelerationType, name: string) => void;
  recordInferenceMetrics: (
    backend: HardwareAccelerationType,
    name: string,
    ttftMs: number,
    tps: number,
    durationMs: number,
    tokensCount: number
  ) => void;
  recordFallback: (fromBackend: string, toBackend: string, reason: string) => void;
  recordAgentTurnDuration: (durationMs: number) => void;
  setBenchmarkResults: (
    results: Record<string, BackendBenchmarkRecord>,
    fastest: HardwareAccelerationType | null,
    modelId: string | null
  ) => void;
  setBenchmarking: (isBenchmarking: boolean) => void;
}

export const useInferenceTelemetryStore = create<InferenceTelemetryStore>((set) => ({
  activeBackend: 'GPU',
  backendName: 'GPU Acceleration (OpenCL)',
  userPreference: 'AUTO',
  lastTtftMs: null,
  lastTokensPerSecond: null,
  lastInferenceDurationMs: null,
  recentAgentTurnDurationsMs: [],
  agentTurnP50Ms: null,
  agentTurnP95Ms: null,
  agentTurnCount: 0,
  totalTokensGenerated: 0,
  totalInferenceCount: 0,
  successfulInferenceCount: 0,
  failureCount: 0,
  fallbackCount: 0,
  lastFallbackReason: null,
  benchmarks: {},
  benchmarkModelId: null,
  fastestBenchmarkedBackend: null,
  isBenchmarking: false,

  setUserPreference: (userPreference) => set((state) => {
    let activeBackend = state.activeBackend;
    let backendName = state.backendName;
    if (userPreference === 'GPU') {
      activeBackend = 'GPU';
      backendName = 'GPU Acceleration (OpenCL)';
    } else if (userPreference === 'NPU') {
      activeBackend = 'NPU';
      backendName = 'NPU Acceleration (Hexagon HTP)';
    } else if (userPreference === 'CPU') {
      activeBackend = 'CPU';
      backendName = 'CPU Vector Engine (ARM NEON)';
    } else if (userPreference === 'AUTO') {
      activeBackend = state.fastestBenchmarkedBackend || 'GPU';
      backendName = activeBackend === 'GPU' ? 'GPU Acceleration (Auto)' : activeBackend === 'NPU' ? 'NPU Acceleration (Auto)' : 'CPU Vector Engine (Auto)';
    }
    return { userPreference, activeBackend, backendName };
  }),

  setActiveBackend: (activeBackend, backendName) => set({ activeBackend, backendName }),

  recordInferenceMetrics: (backend, name, ttftMs, tps, durationMs, tokensCount) =>
    set((state) => ({
      activeBackend: backend,
      backendName: name,
      lastTtftMs: Math.round(ttftMs),
      lastTokensPerSecond: Number(tps.toFixed(1)),
      lastInferenceDurationMs: Math.round(durationMs),
      totalTokensGenerated: state.totalTokensGenerated + tokensCount,
      totalInferenceCount: state.totalInferenceCount + 1,
      successfulInferenceCount: state.successfulInferenceCount + 1,
    })),

  recordFallback: (fromBackend, toBackend, reason) =>
    set((state) => ({
      fallbackCount: state.fallbackCount + 1,
      lastFallbackReason: `${fromBackend} -> ${toBackend}: ${reason}`,
    })),

  recordAgentTurnDuration: (durationMs) =>
    set((state) => {
      if (!Number.isFinite(durationMs) || durationMs < 0) return state;
      const recentAgentTurnDurationsMs = [...state.recentAgentTurnDurationsMs, Math.round(durationMs)].slice(-200);
      return {
        recentAgentTurnDurationsMs,
        agentTurnP50Ms: calculatePercentile(recentAgentTurnDurationsMs, 0.5),
        agentTurnP95Ms: calculatePercentile(recentAgentTurnDurationsMs, 0.95),
        agentTurnCount: state.agentTurnCount + 1,
      };
    }),

  setBenchmarkResults: (benchmarks, fastest, benchmarkModelId) =>
    set({
      benchmarks,
      benchmarkModelId,
      fastestBenchmarkedBackend: fastest,
    }),

  setBenchmarking: (isBenchmarking) => set({ isBenchmarking }),
}));
