import type { AcceleratorBackend } from '../adaptive/BackendCapabilities';
import type { KvCacheArchitectureParams } from '../adaptive/MemoryEstimator';

export interface LitertModelInfo {
  id: string;
  name: string;
  version: string;
  format: 'LITERTLM';
  fileName: string;
  downloadUrl: string;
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
 * Verified high-accuracy LiteRT-LM model catalog (.litertlm only).
 */
export const LITERT_MODEL_CATALOG: readonly LitertModelInfo[] = [
  {
    id: 'qwen3-0.6b-litertlm',
    name: 'Qwen 3 · 0.6B (INT4 Fast)',
    version: '1.0.0',
    format: 'LITERTLM',
    fileName: 'Qwen3-0.6B_dynamic_wi4b32_afp32.litertlm',
    downloadUrl:
      'https://huggingface.co/litert-community/Qwen3-0.6B/resolve/main/Qwen3-0.6B_dynamic_wi4b32_afp32.litertlm',
    sha256: 'bf1aba9ce8d963124407353c6aa4cbf72eba78db21ae133de983eac672ce83e0',
    sizeBytes: 343_490_560,
    architecture: 'qwen3',
    quantization: 'INT4',
    contextLength: 1024,
    supportedBackends: ['CPU', 'GPU'],
    minimumRamBytes: 2_400_000_000,
    kvCacheParams: {
      numLayers: 28,
      numKvHeads: 8,
      headDim: 128,
      kvPrecisionBytes: 2,
    },
    license: 'Apache-2.0',
  },
  {
    id: 'gemma3-1b-it-int4-litertlm',
    name: 'Gemma 3 · 1B IT (LiteRT-LM)',
    version: '1.0.0',
    format: 'LITERTLM',
    fileName: 'gemma3-1b-it-int4.litertlm',
    downloadUrl:
      'https://huggingface.co/litert-community/Gemma3-1B-IT/resolve/main/gemma3-1b-it-int4.litertlm',
    sha256: '1325ae366d31950f137c9c357b9fa89448b176d76998180c08ceaca78bba98be',
    sizeBytes: 584_417_280,
    architecture: 'gemma3',
    quantization: 'INT4',
    contextLength: 4096,
    supportedBackends: ['CPU', 'GPU'],
    minimumRamBytes: 2_600_000_000,
    kvCacheParams: {
      numLayers: 26,
      numKvHeads: 1,
      headDim: 256,
      kvPrecisionBytes: 2,
    },
    license: 'Gemma',
  },
  {
    id: 'qwen2.5-1.5b-instruct-litertlm',
    name: 'Qwen 2.5 · 1.5B Instruct (LiteRT-LM)',
    version: '1.0.0',
    format: 'LITERTLM',
    fileName: 'Qwen2.5-1.5B-Instruct_multi-prefill-seq_q8_ekv4096.litertlm',
    downloadUrl:
      'https://huggingface.co/litert-community/Qwen2.5-1.5B-Instruct/resolve/main/Qwen2.5-1.5B-Instruct_multi-prefill-seq_q8_ekv4096.litertlm',
    sha256: 'c4a9b7289365ab80fe599b844b77ad253eb3c53fb0e5d963d699146a6f01255e',
    sizeBytes: 1_597_922_856,
    architecture: 'qwen2.5',
    quantization: 'INT8',
    contextLength: 4096,
    supportedBackends: ['CPU', 'GPU'],
    minimumRamBytes: 4_500_000_000,
    kvCacheParams: {
      numLayers: 28,
      numKvHeads: 2,
      headDim: 128,
      kvPrecisionBytes: 2,
    },
    license: 'Apache-2.0',
  },
];

export function getLitertModelById(modelId: string): LitertModelInfo | undefined {
  return LITERT_MODEL_CATALOG.find((m) => m.id === modelId);
}

export function findLitertModelByPath(modelPath: string): LitertModelInfo | undefined {
  const lower = modelPath.toLowerCase();
  return LITERT_MODEL_CATALOG.find((m) => lower.endsWith(m.fileName.toLowerCase()));
}
