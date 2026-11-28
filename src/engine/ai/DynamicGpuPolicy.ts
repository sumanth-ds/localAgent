import type { NativeBackendDeviceInfo } from './LlamaTypes';
import { GPU_OFFLOAD_ALL, type KvCacheType } from './HardwareAccelerationDetector';
import type { RuntimeWorkloadLimits } from './RuntimeWorkloadPolicy';

export interface GpuMemoryBudget {
  reportedDeviceCapacityBytes: number | null;
  estimatedAvailableBytes: number | null;
  estimatedModelGpuBytes: number | null;
}

export interface ModelOffloadProfile {
  modelId: string;
  architecture: string;
  totalLayers: number;
  estimatedGpuBytesByLayerCount: Record<number, number>;
}

export interface GpuPolicyCacheKey {
  modelId: string;
  backend: string;
  deviceName: string;
  runtimeVersion: string;
  contextLength: number;
}

export interface DynamicGpuConfigInput {
  modelId: string;
  modelSizeBytes: number | null;
  gpuDevice: NativeBackendDeviceInfo | null;
  availableRamMb: number | null;
  contextLength: number;
  workloadLimits: RuntimeWorkloadLimits;
  cacheTypeK?: KvCacheType;
  cacheTypeV?: KvCacheType;
  runtimeVersion?: string;
}

export interface DynamicGpuConfigResult {
  nGpuLayers: number;
  candidateLayerTiers: number[];
  batchSize: number;
  uBatchSize: number;
  flashAttnType: 'auto' | 'on' | 'off';
  memoryBudget: GpuMemoryBudget;
  offloadProfile: ModelOffloadProfile;
  cacheKey: GpuPolicyCacheKey;
  isConservativeFallback: boolean;
}

const MB = 1024 * 1024;
const DEFAULT_BACKEND_OVERHEAD_BYTES = 160 * MB;
const DEFAULT_RUNTIME_VERSION = 'llama.rn-0.13.0-rc.8';

const cachedConfigs = new Map<string, DynamicGpuConfigResult>();

function serializeCacheKey(key: GpuPolicyCacheKey): string {
  return `${key.modelId}::${key.backend}::${key.deviceName}::${key.runtimeVersion}::${key.contextLength}`;
}

export function inferModelArchitecture(modelId: string): { architecture: string; totalLayers: number } {
  const id = modelId.toLowerCase();
  if (id.includes('smollm2-135m')) return { architecture: 'llama', totalLayers: 30 };
  if (id.includes('smollm2-360m')) return { architecture: 'llama', totalLayers: 32 };
  if (id.includes('qwen2.5-0.5b') || id.includes('qwen3-0.6b')) {
    return { architecture: 'qwen2', totalLayers: 24 };
  }
  if (id.includes('llama-3.2-1b')) return { architecture: 'llama', totalLayers: 16 };
  if (id.includes('qwen2.5-1.5b') || id.includes('smollm2-1.7b')) {
    return { architecture: 'qwen2', totalLayers: 28 };
  }
  if (id.includes('3b') || id.includes('3.2-3b')) return { architecture: 'llama', totalLayers: 36 };
  return { architecture: 'transformer', totalLayers: 28 };
}

export function estimateKvCacheBytes(
  contextLength: number,
  totalLayers: number,
  cacheTypeK: KvCacheType = 'q8_0',
  cacheTypeV: KvCacheType = 'q8_0'
): number {
  const bytesPerElem = (type: KvCacheType) =>
    type === 'f32' ? 4 : type === 'f16' ? 2 : type === 'q8_0' ? 1 : 0.6;
  const hiddenDimEstimate = 1024;
  const perTokenPerLayer = hiddenDimEstimate * (bytesPerElem(cacheTypeK) + bytesPerElem(cacheTypeV));
  return Math.round(contextLength * totalLayers * perTokenPerLayer);
}

export function estimateRequiredGpuBytes(params: {
  modelSizeBytes: number;
  totalLayers: number;
  targetLayers: number;
  contextLength: number;
  batchSize: number;
  uBatchSize: number;
  cacheTypeK?: KvCacheType;
  cacheTypeV?: KvCacheType;
}): number {
  const ratio = Math.min(1, Math.max(0, params.targetLayers / Math.max(1, params.totalLayers)));
  const gpuWeightsBytes = Math.round(params.modelSizeBytes * ratio);
  const kvCacheBytes = estimateKvCacheBytes(
    params.contextLength,
    Math.max(1, Math.round(params.totalLayers * ratio)),
    params.cacheTypeK,
    params.cacheTypeV
  );
  const computeBufferBytes = Math.round((params.batchSize + params.uBatchSize) * 160 * 1024);
  return gpuWeightsBytes + kvCacheBytes + computeBufferBytes + DEFAULT_BACKEND_OVERHEAD_BYTES;
}

export function buildModelOffloadProfile(
  modelId: string,
  modelSizeBytes: number | null,
  contextLength: number,
  batchSize: number,
  uBatchSize: number,
  cacheTypeK?: KvCacheType,
  cacheTypeV?: KvCacheType
): ModelOffloadProfile {
  const { architecture, totalLayers } = inferModelArchitecture(modelId);
  const effectiveSize = modelSizeBytes && modelSizeBytes > 0 ? modelSizeBytes : 500 * MB;
  const quarter = Math.max(4, Math.floor(totalLayers * 0.25));
  const half = Math.max(8, Math.floor(totalLayers * 0.5));
  const threeQuarter = Math.max(12, Math.floor(totalLayers * 0.75));
  const sampleCounts = Array.from(new Set([quarter, half, threeQuarter, totalLayers]));

  const estimatedGpuBytesByLayerCount: Record<number, number> = {};
  for (const count of sampleCounts) {
    estimatedGpuBytesByLayerCount[count] = estimateRequiredGpuBytes({
      modelSizeBytes: effectiveSize,
      totalLayers,
      targetLayers: count,
      contextLength,
      batchSize,
      uBatchSize,
      cacheTypeK,
      cacheTypeV,
    });
  }

  return {
    modelId,
    architecture,
    totalLayers,
    estimatedGpuBytesByLayerCount,
  };
}

export function clearDynamicGpuPolicyCache(): void {
  cachedConfigs.clear();
}

export function resolveDynamicGpuConfig(input: DynamicGpuConfigInput): DynamicGpuConfigResult {
  const cacheKey: GpuPolicyCacheKey = {
    modelId: input.modelId,
    backend: input.gpuDevice?.backend || 'none',
    deviceName: input.gpuDevice?.deviceName || 'none',
    runtimeVersion: input.runtimeVersion || DEFAULT_RUNTIME_VERSION,
    contextLength: input.contextLength,
  };

  const limits = input.workloadLimits;
  const batchSize = Math.min(limits.maxBatchSize, 512);
  const uBatchSize = Math.min(limits.maxUBatchSize, 256);

  const offloadProfile = buildModelOffloadProfile(
    input.modelId,
    input.modelSizeBytes,
    input.contextLength,
    batchSize,
    uBatchSize,
    input.cacheTypeK,
    input.cacheTypeV
  );

  const reportedCapacity =
    input.gpuDevice && input.gpuDevice.maxMemorySize > 0 ? input.gpuDevice.maxMemorySize : null;
  const availableRamBytes =
    input.availableRamMb !== null && input.availableRamMb > 0 ? input.availableRamMb * MB : null;

  // On unified-memory mobile SoCs, live available RAM bounds safe GPU allocation.
  const estimatedAvailableBytes =
    reportedCapacity !== null && availableRamBytes !== null
      ? Math.min(reportedCapacity, Math.round(availableRamBytes * 0.6))
      : availableRamBytes !== null
        ? Math.round(availableRamBytes * 0.55)
        : null;

  if (!input.gpuDevice || !limits.allowGpuOffload || limits.maxGpuLayers <= 0) {
    return {
      nGpuLayers: 0,
      candidateLayerTiers: [0],
      batchSize,
      uBatchSize,
      flashAttnType: 'off',
      memoryBudget: {
        reportedDeviceCapacityBytes: reportedCapacity,
        estimatedAvailableBytes,
        estimatedModelGpuBytes: null,
      },
      offloadProfile,
      cacheKey,
      isConservativeFallback: true,
    };
  }

  // Missing memory telemetry -> conservative partial offload rather than blind full offload
  if (estimatedAvailableBytes === null || input.modelSizeBytes === null) {
    const conservativeLayers = Math.min(
      limits.maxGpuLayers,
      Math.max(8, Math.floor(offloadProfile.totalLayers * 0.5))
    );
    const conservativeBatch = Math.min(batchSize, 256);
    const conservativeUBatch = Math.min(uBatchSize, 128);
    return {
      nGpuLayers: conservativeLayers,
      candidateLayerTiers: Array.from(new Set([conservativeLayers, 8, 0])),
      batchSize: conservativeBatch,
      uBatchSize: conservativeUBatch,
      flashAttnType: 'auto',
      memoryBudget: {
        reportedDeviceCapacityBytes: reportedCapacity,
        estimatedAvailableBytes,
        estimatedModelGpuBytes: null,
      },
      offloadProfile,
      cacheKey,
      isConservativeFallback: true,
    };
  }

  // Select highest offload tier that fits within estimatedAvailableBytes
  const layerCandidates = Object.keys(offloadProfile.estimatedGpuBytesByLayerCount)
    .map(Number)
    .sort((a, b) => b - a);

  let selectedLayers = 0;
  let estimatedModelGpuBytes: number | null = null;
  for (const layerCount of layerCandidates) {
    const required = offloadProfile.estimatedGpuBytesByLayerCount[layerCount];
    if (required <= estimatedAvailableBytes) {
      selectedLayers =
        layerCount >= offloadProfile.totalLayers
          ? Math.min(GPU_OFFLOAD_ALL, limits.maxGpuLayers)
          : Math.min(layerCount, limits.maxGpuLayers);
      estimatedModelGpuBytes = required;
      break;
    }
  }

  const tiers =
    selectedLayers > 0
      ? Array.from(
          new Set([
            selectedLayers,
            Math.max(8, Math.floor(Math.min(selectedLayers, offloadProfile.totalLayers) / 2)),
            0,
          ])
        )
      : [0];

  const result: DynamicGpuConfigResult = {
    nGpuLayers: selectedLayers,
    candidateLayerTiers: tiers,
    batchSize,
    uBatchSize,
    flashAttnType: selectedLayers > 0 ? 'auto' : 'off',
    memoryBudget: {
      reportedDeviceCapacityBytes: reportedCapacity,
      estimatedAvailableBytes,
      estimatedModelGpuBytes,
    },
    offloadProfile,
    cacheKey,
    isConservativeFallback: false,
  };

  cachedConfigs.set(serializeCacheKey(cacheKey), result);
  return result;
}
