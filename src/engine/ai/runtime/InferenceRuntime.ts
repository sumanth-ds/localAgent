import type { AcceleratorBackend, RuntimeEngineId } from '../adaptive/BackendCapabilities';

export interface RuntimeConfig {
  modelId: string;
  modelPath: string;
  backend: AcceleratorBackend;
  contextLength: number;
  maxTokens?: number;
  threads?: number;
  cacheDir?: string;
  systemPrompt?: string;
}

export interface RuntimeInitializationResult {
  success: boolean;
  runtimeId: RuntimeEngineId;
  backend: AcceleratorBackend;
  loadTimeMs: number;
  error?: string;
}

export interface InferenceRequest {
  requestId: string;
  prompt: string;
  systemPrompt?: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  stopSequences?: string[];
  signal?: AbortSignal;
}

export type InferenceEvent =
  | { type: 'token'; requestId: string; text: string }
  | {
      type: 'completed';
      requestId: string;
      fullText: string;
      timeToFirstTokenMs: number;
      decodeTokensPerSec: number;
      totalTokens: number;
    }
  | { type: 'cancelled'; requestId: string }
  | { type: 'error'; requestId: string; error: string };

export interface BenchmarkResult {
  runtimeId: RuntimeEngineId;
  backend: AcceleratorBackend;
  modelId: string;
  loadTimeMs: number;
  timeToFirstTokenMs: number;
  prefillTokensPerSec: number;
  decodeTokensPerSec: number;
  peakMemoryBytes?: number;
  passed: boolean;
  error?: string;
}

export interface RuntimeCapabilities {
  runtimeId: RuntimeEngineId;
  supportedFormats: string[];
  supportedBackends: AcceleratorBackend[];
  supportsStreaming: boolean;
  supportsCancellation: boolean;
}

export interface InferenceRuntime {
  initialize(config: RuntimeConfig): Promise<RuntimeInitializationResult>;
  generate(request: InferenceRequest): AsyncIterable<InferenceEvent>;
  cancel(requestId?: string): Promise<void>;
  unload(): Promise<void>;
  benchmark(): Promise<BenchmarkResult>;
  capabilities(): RuntimeCapabilities;
  isReady(): boolean;
}
