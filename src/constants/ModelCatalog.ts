export interface ModelInfo {
  id: string;
  name: string;
  parameterCount: string;
  quantization: string;
  fileSizeBytes: number;
  formattedSize: string;
  minRamRequirementMb: number;
  isDefault: boolean;
  description: string;
  bestFor: string;
  languages: string;
  license: string;
  fileName: string;
  downloadUrl: string;
  minimumValidBytes: number;
}

/** GGUF model files and metadata verified against their publishers' model repos. */
export const AvailableModels: ModelInfo[] = [
  {
    id: 'qwen2.5-0.5b-instruct-q4_k_m',
    name: 'Qwen 2.5 · 0.5B',
    parameterCount: '0.5 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 491_400_032,
    formattedSize: '491 MB',
    minRamRequirementMb: 2_500,
    isDefault: true,
    description: 'Small, fast general-purpose model for everyday chat and simple tasks.',
    bestFor: 'Fast replies and lower storage use',
    languages: 'Multilingual',
    license: 'Apache-2.0',
    fileName: 'qwen2.5-0.5b-instruct-q4_k_m.gguf',
    downloadUrl: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf',
    minimumValidBytes: 450_000_000,
  },
  {
    id: 'smollm2-360m-instruct-q8_0',
    name: 'SmolLM2 · 360M',
    parameterCount: '360 million',
    quantization: 'Q8_0',
    fileSizeBytes: 386_000_000,
    formattedSize: '386 MB',
    minRamRequirementMb: 2_500,
    isDefault: false,
    description: 'Compact English-focused assistant for lightweight writing and short answers.',
    bestFor: 'English chat on storage-constrained phones',
    languages: 'Primarily English',
    license: 'Apache-2.0',
    fileName: 'smollm2-360m-instruct-q8_0.gguf',
    downloadUrl: 'https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF/resolve/main/smollm2-360m-instruct-q8_0.gguf',
    minimumValidBytes: 350_000_000,
  },
  {
    id: 'qwen2.5-1.5b-instruct-q4_k_m',
    name: 'Qwen 2.5 · 1.5B',
    parameterCount: '1.5 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 1_200_000_000,
    formattedSize: '1.12 GB',
    minRamRequirementMb: 5_000,
    isDefault: false,
    description: 'Larger multilingual model with more capacity for detailed answers and tool selection.',
    bestFor: 'More capable answers when the phone has enough memory',
    languages: 'Multilingual',
    license: 'Apache-2.0',
    fileName: 'qwen2.5-1.5b-instruct-q4_k_m.gguf',
    downloadUrl: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf',
    minimumValidBytes: 1_050_000_000,
  },
];
