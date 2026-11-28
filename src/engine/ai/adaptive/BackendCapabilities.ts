export type AcceleratorBackend = 'CPU' | 'GPU' | 'NPU';

export type RuntimeEngineId = 'litert-lm' | 'llama.cpp';

export interface BackendCapabilities {
  backendName: string;
  runtimeId: RuntimeEngineId;
  accelerator: AcceleratorBackend;
  supportedModels: string[];
  supportedPrecisions: string[];
  supportedOperators: string[];
  initializedSuccessfully: boolean;
  validationInferencePassed: boolean;
  timeToFirstTokenMs?: number;
  prefillTokensPerSec?: number;
  decodeTokensPerSec?: number;
  peakMemoryBytes?: number;
  failureReason?: string;
  probedAtMs: number;
}
