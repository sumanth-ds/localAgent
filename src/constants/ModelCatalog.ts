export type BackendSuitability = 'GPU' | 'NPU' | 'CPU' | 'BALANCED';

export interface ModelInfo {
  id: string;
  name: string;
  parameterCount: string;
  quantization: string;
  fileSizeBytes: number;
  formattedSize: string;
  minRamRequirementMb: number;
  isDefault: boolean;
  isRecommended: boolean;
  description: string;
  bestFor: string;
  languages: string;
  license: string;
  fileName: string;
  downloadUrl: string;
  minimumValidBytes: number;
  sha256: string;
  preferredHardware: BackendSuitability;
  hardwareTag: string;
  contextWindow: number;
}

/**
 * Curated, high-accuracy SHA-256-pinned LiteRT-LM (.litertlm) models only.
 * Legacy GGUF and low-accuracy sub-500M models are excluded.
 */
export const AvailableModels: ModelInfo[] = [
  {
    id: 'qwen3-0.6b-litertlm',
    name: 'Qwen 3 · 0.6B (INT4 Fast)',
    parameterCount: '0.6 billion',
    quantization: 'INT4',
    fileSizeBytes: 343_490_560,
    formattedSize: '328 MB',
    minRamRequirementMb: 2_000,
    isDefault: true,
    isRecommended: true,
    preferredHardware: 'CPU',
    hardwareTag: 'LiteRT-LM · INT4 Fast (CPU / GPU)',
    contextWindow: 1024,
    description:
      'Quantized INT4 Qwen 3 model packaged for LiteRT-LM with fast prefill/decode and low RAM footprint.',
    bestFor: 'Fast offline chat, voice assistant, and tool calling on 4GB+ RAM devices',
    languages: 'Multilingual',
    license: 'Apache-2.0',
    fileName: 'Qwen3-0.6B_dynamic_wi4b32_afp32.litertlm',
    downloadUrl:
      'https://huggingface.co/litert-community/Qwen3-0.6B/resolve/main/Qwen3-0.6B_dynamic_wi4b32_afp32.litertlm',
    minimumValidBytes: 310_000_000,
    sha256: 'bf1aba9ce8d963124407353c6aa4cbf72eba78db21ae133de983eac672ce83e0',
  },
  {
    id: 'gemma3-1b-it-int4-litertlm',
    name: 'Gemma 3 · 1B IT (LiteRT-LM)',
    parameterCount: '1.0 billion',
    quantization: 'INT4',
    fileSizeBytes: 584_417_280,
    formattedSize: '557 MB',
    minRamRequirementMb: 2_600,
    isDefault: false,
    isRecommended: true,
    preferredHardware: 'BALANCED',
    hardwareTag: 'LiteRT-LM · GPU / CPU (Gemma License)',
    contextWindow: 4096,
    description:
      'Google Gemma 3 1B instruction-tuned INT4 model for strong reasoning and concise responses.',
    bestFor: 'High-accuracy instruction following and summarization (requires Gemma license acceptance)',
    languages: 'Multilingual',
    license: 'Gemma',
    fileName: 'gemma3-1b-it-int4.litertlm',
    downloadUrl:
      'https://huggingface.co/litert-community/Gemma3-1B-IT/resolve/main/gemma3-1b-it-int4.litertlm',
    minimumValidBytes: 520_000_000,
    sha256: '1325ae366d31950f137c9c357b9fa89448b176d76998180c08ceaca78bba98be',
  },
  {
    id: 'qwen2.5-1.5b-instruct-litertlm',
    name: 'Qwen 2.5 · 1.5B Instruct (LiteRT-LM)',
    parameterCount: '1.5 billion',
    quantization: 'INT8',
    fileSizeBytes: 1_597_922_856,
    formattedSize: '1.49 GB',
    minRamRequirementMb: 4_500,
    isDefault: false,
    isRecommended: true,
    preferredHardware: 'BALANCED',
    hardwareTag: 'LiteRT-LM · High Accuracy (6GB+ RAM)',
    contextWindow: 4096,
    description:
      'High-accuracy Qwen 2.5 1.5B INT8 model with 4096-token context for complex reasoning and tool use.',
    bestFor: 'Complex reasoning, multi-step planning, and structured tool calling on mid-range/flagship phones',
    languages: 'Multilingual (29+ languages)',
    license: 'Apache-2.0',
    fileName: 'Qwen2.5-1.5B-Instruct_multi-prefill-seq_q8_ekv4096.litertlm',
    downloadUrl:
      'https://huggingface.co/litert-community/Qwen2.5-1.5B-Instruct/resolve/main/Qwen2.5-1.5B-Instruct_multi-prefill-seq_q8_ekv4096.litertlm',
    minimumValidBytes: 1_450_000_000,
    sha256: 'c4a9b7289365ab80fe599b844b77ad253eb3c53fb0e5d963d699146a6f01255e',
  },
];

/** Suggests a model using free RAM first, and only prefers GPU-oriented models when a runtime GPU is validated. */
export function getRecommendedModelForDevice(
  totalRamMb: number | null,
  hasGpu = false,
  availableRamMb: number | null = null
): {
  model: ModelInfo;
  reason: string;
} {
  const usableRamMb =
    availableRamMb ?? (totalRamMb !== null ? Math.round(totalRamMb * 0.5) : null);
  const canFit = (model: ModelInfo) =>
    usableRamMb !== null && usableRamMb + 500 >= model.minRamRequirementMb;

  const qwen3Small =
    AvailableModels.find((m) => m.id === 'qwen3-0.6b-litertlm') || AvailableModels[0];

  if (
    (totalRamMb !== null && totalRamMb < 3000) ||
    (usableRamMb !== null && usableRamMb < 1600)
  ) {
    return {
      model: qwen3Small,
      reason: 'Smallest-footprint LiteRT-LM model for devices with limited available memory.',
    };
  }

  const qwen15b = AvailableModels.find((m) => m.id === 'qwen2.5-1.5b-instruct-litertlm');
  if (hasGpu && qwen15b && canFit(qwen15b)) {
    return {
      model: qwen15b,
      reason:
        'High-accuracy 1.5B LiteRT-LM model selected for validated GPU backend and available RAM.',
    };
  }

  const gemma1b = AvailableModels.find((m) => m.id === 'gemma3-1b-it-int4-litertlm');
  if (hasGpu && gemma1b && canFit(gemma1b)) {
    return {
      model: gemma1b,
      reason: 'Gemma 3 1B INT4 selected because an inference GPU backend is available on this build.',
    };
  }

  if (canFit(qwen3Small)) {
    return {
      model: qwen3Small,
      reason: 'Compact high-accuracy LiteRT-LM model selected for the available memory budget.',
    };
  }

  return {
    model: qwen3Small,
    reason:
      usableRamMb === null
        ? 'Memory is unavailable; this is a conservative starting model. Check free RAM before downloading.'
        : 'Smallest LiteRT-LM model that fits the current available-memory estimate.',
  };
}

/**
 * Checks whether a model is supported by the device hardware:
 * 1. Required RAM must not exceed total device RAM
 * 2. NPU-specific models require NPU hardware availability
 * 3. GPU-specific models require GPU hardware availability
 */
export function isModelSupportedByDevice(
  model: ModelInfo,
  totalRamMb: number | null,
  hasGpu: boolean,
  hasNpu: boolean
): boolean {
  if (totalRamMb !== null && totalRamMb > 0) {
    if (model.minRamRequirementMb > totalRamMb) {
      return false;
    }
  }

  if (model.preferredHardware === 'NPU' && !hasNpu) {
    return false;
  }

  if (model.preferredHardware === 'GPU' && !hasGpu) {
    return false;
  }

  return true;
}

export function getSupportedModelsForDevice(
  totalRamMb: number | null,
  hasGpu: boolean,
  hasNpu: boolean
): ModelInfo[] {
  return AvailableModels.filter((model) =>
    isModelSupportedByDevice(model, totalRamMb, hasGpu, hasNpu)
  );
}
