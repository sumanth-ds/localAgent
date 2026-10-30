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
}

export const AvailableModels: ModelInfo[] = [
  {
    id: 'qwen2.5-0.5b-instruct-q4_k_m',
    name: 'Qwen 2.5 0.5B Instruct',
    parameterCount: '490M',
    quantization: 'Q4_K_M',
    fileSizeBytes: 491400032,
    formattedSize: '491 MB',
    minRamRequirementMb: 2000,
    isDefault: true,
    description: 'Small multilingual local model. Download once; prompts are then processed on this device.',
  },
  {
    id: 'smollm2-360m-instruct-q4_k_m',
    name: 'SmolLM2 360M Instruct',
    parameterCount: '360M',
    quantization: 'Q4_K_M',
    fileSizeBytes: 293601280,
    formattedSize: '280 MB',
    minRamRequirementMb: 2800,
    isDefault: false,
    description: 'Not available in the current in-app model library.',
  },
  {
    id: 'llama-3.2-1b-instruct-q4_k_m',
    name: 'Llama 3.2 1B Instruct',
    parameterCount: '1.23B',
    quantization: 'Q4_K_M',
    fileSizeBytes: 891289600,
    formattedSize: '850 MB',
    minRamRequirementMb: 5500,
    isDefault: false,
    description: 'Not available in the current in-app model library.',
  },
];
