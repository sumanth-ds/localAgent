export interface NativeBackendDeviceInfo {
  deviceName: string;
  backend: string;
  type: string;
  maxAllocSize: number;
  maxMemorySize: number;
  supportsHalf?: boolean;
  metadata?: Record<string, unknown>;
}

export interface LlamaCompletionTokenData {
  token: string;
  content?: string;
}

export interface LlamaCompletionResult {
  text?: string;
  content?: string;
  tokens_predicted?: number;
  timings?: {
    prompt_ms?: number;
    predicted_ms?: number;
    predicted_per_second?: number;
  };
}

export interface LlamaContext {
  gpu?: boolean;
  reasonNoGPU?: string;
  selectedDevices?: string[];
  devices?: string[];
  completion: (
    params: Record<string, unknown>,
    callback?: (data: LlamaCompletionTokenData) => void
  ) => Promise<LlamaCompletionResult>;
  stopCompletion: () => Promise<void>;
  release: () => Promise<void>;
}

export async function getBackendDevicesInfo(): Promise<NativeBackendDeviceInfo[]> {
  return [];
}

export async function initLlama(_params: Record<string, unknown>): Promise<LlamaContext> {
  throw new Error('llama.rn has been removed in favor of LiteRT-LM');
}
