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

/** SHA-256-pinned on-device GGUF models categorized by hardware suitability. */
export const AvailableModels: ModelInfo[] = [
  // ── 1. Recommended & accelerator-suitable ───────────────────────────────
  {
    id: 'qwen3-0.6b-litertlm',
    name: 'Qwen 3 · 0.6B (LiteRT-LM)',
    parameterCount: '0.6 billion',
    quantization: 'INT8',
    fileSizeBytes: 614_000_000,
    formattedSize: '586 MB',
    minRamRequirementMb: 2_400,
    isDefault: true,
    isRecommended: true,
    preferredHardware: 'GPU',
    hardwareTag: 'LiteRT-LM (CPU / Validated GPU)',
    contextWindow: 2048,
    description: 'Official LiteRT-LM on-device model compatible with CPU baseline and validated GPU acceleration.',
    bestFor: 'Fast offline chat, voice assistant, and tool calling with LiteRT-LM',
    languages: 'Multilingual',
    license: 'Apache-2.0',
    fileName: 'Qwen3-0.6B.litertlm',
    downloadUrl: 'https://huggingface.co/litert-community/Qwen3-0.6B/resolve/main/Qwen3-0.6B.litertlm',
    minimumValidBytes: 550_000_000,
    sha256: 'c5f39b4191926786c3e6668b62af4d6eb15248dfc7a5348252a9b406f33f2108',
  },
  {
    id: 'qwen2.5-0.5b-instruct-q4_k_m',
    name: 'Qwen 2.5 · 0.5B',
    parameterCount: '0.5 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 491_400_032,
    formattedSize: '491 MB',
    minRamRequirementMb: 2_500,
    isDefault: false,
    isRecommended: true,
    preferredHardware: 'GPU',
    hardwareTag: 'GPU / NPU Preferred (when available)',
    contextWindow: 4096,
    description: 'Small multilingual model; GPU or NPU offload depends on the native runtime available on this device.',
    bestFor: 'Lowest latency voice assistant and general everyday mobile tasks',
    languages: 'Multilingual (English, Chinese, Spanish, etc.)',
    license: 'Apache-2.0',
    fileName: 'qwen2.5-0.5b-instruct-q4_k_m.gguf',
    downloadUrl: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf',
    minimumValidBytes: 450_000_000,
    sha256: '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db',
  },
  {
    id: 'smollm2-360m-instruct-q8_0',
    name: 'SmolLM2 · 360M',
    parameterCount: '360 million',
    quantization: 'Q8_0',
    fileSizeBytes: 386_000_000,
    formattedSize: '386 MB',
    minRamRequirementMb: 2_000,
    isDefault: false,
    isRecommended: true,
    preferredHardware: 'CPU',
    hardwareTag: 'CPU Fast & Efficient',
    contextWindow: 2048,
    description: 'Compact assistant optimized for ARM NEON SIMD vector operations.',
    bestFor: 'Instant English chat with minimal battery consumption',
    languages: 'Primarily English',
    license: 'Apache-2.0',
    fileName: 'smollm2-360m-instruct-q8_0.gguf',
    downloadUrl: 'https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF/resolve/main/smollm2-360m-instruct-q8_0.gguf',
    minimumValidBytes: 350_000_000,
    sha256: '48ab3034d0dd401fbc721eb1df3217902fee7dab9078992d66431f09b7750201',
  },
  {
    id: 'llama-3.2-1b-instruct-q4_k_m',
    name: 'Llama 3.2 · 1B',
    parameterCount: '1.2 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 800_000_000,
    formattedSize: '800 MB',
    minRamRequirementMb: 3_500,
    isDefault: false,
    isRecommended: true,
    preferredHardware: 'GPU',
    hardwareTag: 'GPU / NPU Accelerated',
    contextWindow: 4096,
    description: 'Meta’s cutting-edge mobile instruction model with high reasoning capability.',
    bestFor: 'Nuanced dialogue, creative writing, and complex tool calling',
    languages: 'Multilingual',
    license: 'Llama 3.2 Community',
    fileName: 'Llama-3.2-1B-Instruct-Q4_K_M.gguf',
    downloadUrl: 'https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf',
    minimumValidBytes: 750_000_000,
    sha256: '6f85a640a97cf2bf5b8e764087b1e83da0fdb51d7c9fab7d0fece9385611df83',
  },
  {
    id: 'qwen2.5-1.5b-instruct-q4_k_m',
    name: 'Qwen 2.5 · 1.5B',
    parameterCount: '1.5 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 1_200_000_000,
    formattedSize: '1.12 GB',
    minRamRequirementMb: 4_500,
    isDefault: false,
    isRecommended: true,
    preferredHardware: 'GPU',
    hardwareTag: 'GPU High Capacity',
    contextWindow: 4096,
    description: 'Powerful multilingual model for complex reasoning and structured responses.',
    bestFor: 'Detailed explanations and code assistance on devices with 6+ GB RAM',
    languages: 'Multilingual (29+ languages)',
    license: 'Apache-2.0',
    fileName: 'qwen2.5-1.5b-instruct-q4_k_m.gguf',
    downloadUrl: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf',
    minimumValidBytes: 1_050_000_000,
    sha256: '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e',
  },

  // ── 2. CPU Ultra-Light & Low Power ──────────────────────────────────────
  {
    id: 'smollm2-135m-instruct-q8_0',
    name: 'SmolLM2 · 135M',
    parameterCount: '135 million',
    quantization: 'Q8_0',
    fileSizeBytes: 144_811_360,
    formattedSize: '145 MB',
    minRamRequirementMb: 1_200,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'CPU',
    hardwareTag: 'CPU Ultra-Light',
    contextWindow: 2048,
    description: 'Featherweight model designed for low-RAM phones and near-zero battery draw.',
    bestFor: 'Basic voice intents and commands on low-spec devices',
    languages: 'English',
    license: 'Apache-2.0',
    fileName: 'smollm2-135m-instruct-q8_0.gguf',
    downloadUrl: 'https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q8_0.gguf',
    minimumValidBytes: 130_000_000,
    sha256: '5a1395716f7913741cc51d98581b9b1228d80987a9f7d3664106742eb06bba83',
  },
  {
    id: 'mobilellm-125m-instruct-q8_0',
    name: 'MobileLLM · 125M',
    parameterCount: '125 million',
    quantization: 'Q8_0',
    fileSizeBytes: 152_852_384,
    formattedSize: '153 MB',
    minRamRequirementMb: 1_200,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'CPU',
    hardwareTag: 'CPU Ultra-Light',
    contextWindow: 2048,
    description: 'Meta’s ultra-compact mobile architecture optimized for edge devices.',
    bestFor: 'Device commands, quick arithmetic, and low storage phones',
    languages: 'English',
    license: 'Apache-2.0',
    fileName: 'mobilellm-125m-instruct-q8_0.gguf',
    downloadUrl: 'https://huggingface.co/pjh64/MobileLLM-125M-GGUF/resolve/main/MobileLLM-143M-Q8_0.gguf',
    minimumValidBytes: 140_000_000,
    sha256: 'bf3dac6385e27998f51987099265ea706b51a402f7fb422c1cecf25f04e88c6c',
  },
  {
    id: 'danube3-500m-chat-q4_k_m',
    name: 'H2O Danube3 · 500M',
    parameterCount: '500 million',
    quantization: 'Q4_K_M',
    fileSizeBytes: 340_000_000,
    formattedSize: '340 MB',
    minRamRequirementMb: 2_200,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'CPU',
    hardwareTag: 'CPU Compact',
    contextWindow: 4096,
    description: 'H2O.ai’s purpose-built mobile model with efficient token generation.',
    bestFor: 'Fast question answering and lightweight mobile workflows',
    languages: 'English',
    license: 'Apache-2.0',
    fileName: 'h2o-danube3-500m-chat-q4_k_m.gguf',
    downloadUrl: 'https://huggingface.co/h2oai/h2o-danube3-500m-chat-GGUF/resolve/main/h2o-danube3-500m-chat-Q4_K_M.gguf',
    minimumValidBytes: 300_000_000,
    sha256: '021f78849c5670ecb2aa4cd7c5972eee0a3c9e41e33e5902c408a2ab989f0b43',
  },
  {
    id: 'mobilellm-350m-instruct-q4_k_m',
    name: 'MobileLLM · 376M',
    parameterCount: '376 million',
    quantization: 'Q4_K_M',
    fileSizeBytes: 242_000_000,
    formattedSize: '242 MB',
    minRamRequirementMb: 1_200,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'CPU',
    hardwareTag: 'CPU Fast',
    contextWindow: 2048,
    description: 'Deep-and-thin mobile architecture by Meta with strong conversational flow.',
    bestFor: 'Efficient conversational turn-taking with low CPU latency',
    languages: 'English',
    license: 'Apache-2.0',
    fileName: 'mobilellm-376m-instruct-q4_k_m.gguf',
    downloadUrl: 'https://huggingface.co/pjh64/MobileLLM-350M-GGUF/resolve/main/MobileLLM-376M-Q4_K_M.gguf',
    minimumValidBytes: 200_000_000,
    sha256: '1c81fc899bc1c8275f3b29d56114ade400977cbd63b0a51f7765f431469e195d',
  },
  {
    id: 'tinyllama-1.1b-chat-q4_k_m',
    name: 'TinyLlama · 1.1B',
    parameterCount: '1.1 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 669_000_000,
    formattedSize: '669 MB',
    minRamRequirementMb: 3_000,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'CPU',
    hardwareTag: 'CPU / GPU Balanced',
    contextWindow: 2048,
    description: 'Class-leading compact 1.1B model pre-trained on 3 trillion tokens.',
    bestFor: 'General offline assistance, notes summarization, and quick facts',
    languages: 'English',
    license: 'Apache-2.0',
    fileName: 'tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf',
    downloadUrl: 'https://huggingface.co/TheBloke/TinyLlama-1.1B-Chat-v1.0-GGUF/resolve/main/tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf',
    minimumValidBytes: 600_000_000,
    sha256: '9fecc3b3cd76bba89d504f29b616eedf7da85b96540e490ca5824d3f7d2776a0',
  },
  // ── 3. High Performance GPU & NPU Accelerated ──────────────────────────
  {
    id: 'deepseek-r1-distill-qwen-1.5b-q4_k_m',
    name: 'DeepSeek R1 · 1.5B',
    parameterCount: '1.5 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 1_120_000_000,
    formattedSize: '1.12 GB',
    minRamRequirementMb: 4_500,
    isDefault: false,
    isRecommended: true,
    preferredHardware: 'GPU',
    hardwareTag: 'GPU / NPU Reasoning',
    contextWindow: 4096,
    description: 'Distilled reasoning model trained with reinforcement learning for logic and math.',
    bestFor: 'Step-by-step reasoning, mathematical problem solving, and complex logic',
    languages: 'Multilingual',
    license: 'MIT',
    fileName: 'DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf',
    downloadUrl: 'https://huggingface.co/bartowski/DeepSeek-R1-Distill-Qwen-1.5B-GGUF/resolve/main/DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf',
    minimumValidBytes: 1_000_000_000,
    sha256: '1741e5b2d062b07acf048bf0d2c514dadf2a48f94e2b4aa0cfe069af3838ee2f',
  },
  {
    id: 'internlm2_5-1.8b-chat-q4_k_m',
    name: 'InternLM 2.5 · 1.8B',
    parameterCount: '1.8 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 1_220_000_000,
    formattedSize: '1.22 GB',
    minRamRequirementMb: 5_000,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'GPU',
    hardwareTag: 'GPU High Context',
    contextWindow: 8192,
    description: 'Long-context model supporting up to 8K tokens on mobile hardware.',
    bestFor: 'Long document reading, meeting notes digestion, and cross-topic recall',
    languages: 'Multilingual',
    license: 'Apache-2.0',
    fileName: 'internlm2_5-1_8b-chat-Q4_K_M.gguf',
    downloadUrl: 'https://huggingface.co/internlm/internlm2_5-1_8b-chat-gguf/resolve/main/internlm2_5-1_8b-chat-q4_k_m.gguf',
    minimumValidBytes: 1_100_000_000,
    sha256: 'ceb5ea45cddf01b024f6d5d082bcac2d3fffbc62e72fcfa543cfc6f84b805873',
  },
  {
    id: 'smollm2-1.7b-instruct-q4_k_m',
    name: 'SmolLM2 · 1.7B',
    parameterCount: '1.7 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 1_060_000_000,
    formattedSize: '1.06 GB',
    minRamRequirementMb: 4_500,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'GPU',
    hardwareTag: 'GPU / NPU Balanced',
    contextWindow: 4096,
    description: 'Hugging Face’s flagship compact model trained on Cosmopedia v2.',
    bestFor: 'Factual recall, general writing, and natural conversation',
    languages: 'English',
    license: 'Apache-2.0',
    fileName: 'smollm2-1.7b-instruct-q4_k_m.gguf',
    downloadUrl: 'https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF/resolve/main/smollm2-1.7b-instruct-q4_k_m.gguf',
    minimumValidBytes: 980_000_000,
    sha256: 'decd2598bc2c8ed08c19adc3c8fdd461ee19ed5708679d1c54ef54a5a30d4f33',
  },
  {
    id: 'gemma-2-2b-it-q4_k_m',
    name: 'Gemma 2 · 2B',
    parameterCount: '2.6 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 1_630_000_000,
    formattedSize: '1.63 GB',
    minRamRequirementMb: 6_000,
    isDefault: false,
    isRecommended: true,
    preferredHardware: 'BALANCED',
    hardwareTag: 'Balanced / High RAM',
    contextWindow: 4096,
    description: 'Google’s state-of-the-art compact architecture for high-accuracy reasoning.',
    bestFor: 'Flagship devices seeking the highest output quality and accuracy',
    languages: 'Multilingual',
    license: 'Gemma Terms of Use',
    fileName: 'gemma-2-2b-it-Q4_K_M.gguf',
    downloadUrl: 'https://huggingface.co/bartowski/gemma-2-2b-it-GGUF/resolve/main/gemma-2-2b-it-Q4_K_M.gguf',
    minimumValidBytes: 1_500_000_000,
    sha256: 'e0aee85060f168f0f2d8473d7ea41ce2f3230c1bc1374847505ea599288a7787',
  },
  {
    id: 'phi-2-2.7b-chat-q4_k_m',
    name: 'Phi-2 · 2.7B',
    parameterCount: '2.7 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 1_780_000_000,
    formattedSize: '1.78 GB',
    minRamRequirementMb: 6_500,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'GPU',
    hardwareTag: 'GPU Heavy',
    contextWindow: 2048,
    description: 'Microsoft’s textbook-trained compact model demonstrating strong reasoning.',
    bestFor: 'Logic puzzles, coding snippets, and concise explanations',
    languages: 'English',
    license: 'MIT',
    fileName: 'phi-2.Q4_K_M.gguf',
    downloadUrl: 'https://huggingface.co/TheBloke/phi-2-GGUF/resolve/main/phi-2.Q4_K_M.gguf',
    minimumValidBytes: 1_600_000_000,
    sha256: '324356668fa5ba9f4135de348447bb2bbe2467eaa1b8fcfb53719de62fbd2499',
  },
  {
    id: 'llama-3.2-3b-instruct-q4_k_m',
    name: 'Llama 3.2 · 3B',
    parameterCount: '3.2 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 1_950_000_000,
    formattedSize: '1.95 GB',
    minRamRequirementMb: 7_000,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'GPU',
    hardwareTag: 'GPU Flagship',
    contextWindow: 4096,
    description: 'Meta’s 3B model rivaling much larger systems in instruction following.',
    bestFor: 'Complex multi-turn planning, tool calling, and detailed writing',
    languages: 'Multilingual',
    license: 'Llama 3.2 Community',
    fileName: 'Llama-3.2-3B-Instruct-Q4_K_M.gguf',
    downloadUrl: 'https://huggingface.co/bartowski/Llama-3.2-3B-Instruct-GGUF/resolve/main/Llama-3.2-3B-Instruct-Q4_K_M.gguf',
    minimumValidBytes: 1_800_000_000,
    sha256: '6c1a2b41161032677be168d354123594c0e6e67d2b9227c84f296ad037c728ff',
  },
  {
    id: 'qwen2.5-3b-instruct-q4_k_m',
    name: 'Qwen 2.5 · 3B',
    parameterCount: '3.1 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 1_980_000_000,
    formattedSize: '1.98 GB',
    minRamRequirementMb: 7_000,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'GPU',
    hardwareTag: 'GPU Flagship',
    contextWindow: 4096,
    description: 'Highly competitive 3B model outperforming many 7B models in benchmarks.',
    bestFor: 'Multilingual tasks, technical explanations, and structured reasoning',
    languages: 'Multilingual (29+ languages)',
    license: 'Qwen Research / Apache-2.0',
    fileName: 'qwen2.5-3b-instruct-q4_k_m.gguf',
    downloadUrl: 'https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf',
    minimumValidBytes: 1_800_000_000,
    sha256: '626b4a6678b86442240e33df819e00132d3ba7dddfe1cdc4fbb18e0a9615c62d',
  },
  {
    id: 'ministral-3b-instruct-q4_k_m',
    name: 'Ministral · 3B',
    parameterCount: '3.0 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 1_997_337_472,
    formattedSize: '2.00 GB',
    minRamRequirementMb: 7_000,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'GPU',
    hardwareTag: 'GPU Flagship',
    contextWindow: 4096,
    description: 'Mistral AI’s purpose-built edge intelligence model.',
    bestFor: 'High-speed reasoning, function calling, and structured JSON generation',
    languages: 'English, French, German, Spanish, Italian',
    license: 'Mistral Research License',
    fileName: 'ministral-3b-instruct-q4_k_m.gguf',
    downloadUrl: 'https://huggingface.co/QuantFactory/Ministral-3b-instruct-GGUF/resolve/main/Ministral-3b-instruct.Q4_K_M.gguf',
    minimumValidBytes: 1_800_000_000,
    sha256: '88d665cbee7f074f3b283c64d0ea5c356c5d923d635c9ab65d5c17329d41f734',
  },
  {
    id: 'phi-3.5-mini-3.8b-instruct-q4_k_m',
    name: 'Phi-3.5 Mini · 3.8B',
    parameterCount: '3.8 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 2_390_000_000,
    formattedSize: '2.39 GB',
    minRamRequirementMb: 7_500,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'GPU',
    hardwareTag: 'GPU Heavy Flagship',
    contextWindow: 4096,
    description: 'Microsoft’s flagship 3.8B model matching 7B-14B models on reasoning tasks.',
    bestFor: 'Advanced coding, complex logical chains, and high-fidelity output',
    languages: 'Multilingual',
    license: 'MIT',
    fileName: 'Phi-3.5-mini-instruct-Q4_K_M.gguf',
    downloadUrl: 'https://huggingface.co/bartowski/Phi-3.5-mini-instruct-GGUF/resolve/main/Phi-3.5-mini-instruct-Q4_K_M.gguf',
    minimumValidBytes: 2_200_000_000,
    sha256: 'e4165e3a71af97f1b4820da61079826d8752a2088e313af0c7d346796c38eff5',
  },

  // ── 4. Qualcomm Hexagon NPU & Specialized Hardware ─────────────────────
  {
    id: 'qwen2.5-0.5b-instruct-q8_0',
    name: 'Qwen 2.5 · 0.5B (Q8)',
    parameterCount: '0.5 billion',
    quantization: 'Q8_0',
    fileSizeBytes: 540_000_000,
    formattedSize: '540 MB',
    minRamRequirementMb: 2_800,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'NPU',
    hardwareTag: 'NPU / INT8 Precision',
    contextWindow: 4096,
    description: 'High-precision 8-bit quantized version optimal for NPU vector hardware.',
    bestFor: 'Highest accuracy in 0.5B class with zero loss of formatting fidelity',
    languages: 'Multilingual',
    license: 'Apache-2.0',
    fileName: 'qwen2.5-0.5b-instruct-q8_0.gguf',
    downloadUrl: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q8_0.gguf',
    minimumValidBytes: 500_000_000,
    sha256: 'ca59ca7f13d0e15a8cfa77bd17e65d24f6844b554a7b6c12e07a5f89ff76844e',
  },
  {
    id: 'mobilellm-1b-instruct-q4_k_m',
    name: 'MobileLLM · 1B',
    parameterCount: '1.0 billion',
    quantization: 'Q4_K_M',
    fileSizeBytes: 633_901_088,
    formattedSize: '634 MB',
    minRamRequirementMb: 3_200,
    isDefault: false,
    isRecommended: false,
    preferredHardware: 'NPU',
    hardwareTag: 'NPU / Mobile Optimized',
    contextWindow: 2048,
    description: 'Meta’s 1B parameter mobile architecture with deep layer sharing.',
    bestFor: 'Fast edge assistant with low memory bandwidth overhead',
    languages: 'English',
    license: 'Apache-2.0',
    fileName: 'mobilellm-1b-instruct-q4_k_m.gguf',
    downloadUrl: 'https://huggingface.co/pjh64/MobileLLM_1B-GGUF/resolve/main/MobileLLM-1B-Q4_K_M.gguf',
    minimumValidBytes: 600_000_000,
    sha256: 'b89d9df772f170427c48e28d298ec07fa1fff400f7e50fe88268bde2456ab657',
  },
];

/** Suggests a model using free RAM first, and only treats a runtime GPU as usable when detected. */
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

  if ((totalRamMb !== null && totalRamMb < 3000) || (usableRamMb !== null && usableRamMb < 1600)) {
    const model = AvailableModels.find((m) => m.id === 'smollm2-135m-instruct-q8_0') || AvailableModels[0];
    return {
      model,
      reason: 'Smallest-footprint option for devices with limited available memory.',
    };
  }

  const gpuModel = AvailableModels.find((m) => m.id === 'qwen2.5-0.5b-instruct-q4_k_m');
  if (hasGpu && gpuModel && canFit(gpuModel)) {
    return {
      model: gpuModel,
      reason: 'Compact model selected because an inference GPU backend is available on this build.',
    };
  }

  const llamaModel = AvailableModels.find((m) => m.id === 'llama-3.2-1b-instruct-q4_k_m');
  if (llamaModel && canFit(llamaModel)) {
    return {
      model: llamaModel,
      reason: 'Larger instruction model fits the currently available memory budget.',
    };
  }

  const cpuModel = AvailableModels.find((m) => m.id === 'smollm2-360m-instruct-q8_0');
  if (cpuModel && canFit(cpuModel)) {
    return {
      model: cpuModel,
      reason: 'Compact CPU-oriented model selected for the available memory budget.',
    };
  }

  const fallback =
    AvailableModels.filter(canFit).sort((left, right) => left.minRamRequirementMb - right.minRamRequirementMb)[0] ||
    AvailableModels.find((m) => m.id === 'smollm2-135m-instruct-q8_0') ||
    AvailableModels[0];
  return {
    model: fallback,
    reason: usableRamMb === null
      ? 'Memory is unavailable; this is a conservative starting model. Check free RAM before downloading.'
      : 'Smallest model that fits the current available-memory estimate.',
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

/**
 * Returns only models supported by the current hardware configuration
 */
export function getSupportedModelsForDevice(
  totalRamMb: number | null,
  hasGpu: boolean,
  hasNpu: boolean
): ModelInfo[] {
  return AvailableModels.filter((model) =>
    isModelSupportedByDevice(model, totalRamMb, hasGpu, hasNpu)
  );
}
