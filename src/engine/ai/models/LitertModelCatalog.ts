import type { AcceleratorBackend } from '../adaptive/BackendCapabilities';
import type { KvCacheArchitectureParams } from '../adaptive/MemoryEstimator';

export interface LitertModelInfo {
  id: string;
  name: string;
  version: string;
  format: 'LITERTLM';
  fileName: string;
  downloadUrl: string;
  /** Pin exact SHA-256 hex digest from verified release before enabling production download. */
  sha256: string;
  sizeBytes: number;
  architecture: string;
  quantization: string;
  contextLength: number;
  supportedBackends: AcceleratorBackend[];
  minimumRamBytes: number;
  kvCacheParams?: KvCacheArchitectureParams;
  license: string;
}

/**
 * Initial ultra-lightweight LiteRT-LM model catalog.
 * Starts with a single small CPU/GPU-compatible candidate (Qwen3-0.6B.litertlm).
 * Artifact hash must be pinned to the verified upstream release prior to production rollout.
 */
export const LITERT_MODEL_CATALOG: readonly LitertModelInfo[] = [
  {
    id: 'qwen3-0.6b-litertlm',
    name: 'Qwen 3 · 0.6B (LiteRT-LM)',
    version: '1.0.0',
    format: 'LITERTLM',
    fileName: 'Qwen3-0.6B.litertlm',
    downloadUrl:
      'https://huggingface.co/litert-community/Qwen3-0.6B/resolve/main/Qwen3-0.6B.litertlm',
    sha256: 'c5f39b4191926786c3e6668b62af4d6eb15248dfc7a5348252a9b406f33f2108',
    sizeBytes: 614_000_000,
    architecture: 'qwen3',
    quantization: 'INT8',
    contextLength: 2048,
    supportedBackends: ['CPU', 'GPU'],
    minimumRamBytes: 2_500_000_000,
    kvCacheParams: {
      numLayers: 28,
      numKvHeads: 8,
      headDim: 128,
      kvPrecisionBytes: 2,
    },
    license: 'Apache-2.0',
  },
];

export function getLitertModelById(modelId: string): LitertModelInfo | undefined {
  return LITERT_MODEL_CATALOG.find((m) => m.id === modelId);
}
