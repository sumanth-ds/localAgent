/**
 * Hardware Abstraction Layer (HAL) Interface for Local AI Assistant Inference
 * Supports NPU (Qualcomm GenieX/QNN, MediaTek NeuroPilot), GPU (OpenCL/Vulkan), and CPU (ARM NEON/QMX).
 * Strictly avoids deprecated Android NNAPI.
 */

export type AcceleratorType = 'NPU' | 'GPU' | 'CPU';
export type ChipsetVendor = 'Qualcomm' | 'MediaTek' | 'ARM' | 'Generic';

export interface BackendTelemetry {
  tokensPerSecond: number;
  timeToFirstTokenMs: number;
  totalTokensGenerated: number;
  totalInferenceDurationMs: number;
  memoryUsageMb?: number;
  temperatureCelsius?: number;
}

export interface BackendGenerationOptions {
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  stopSequences?: string[];
  onToken?: (token: string) => void;
  signal?: AbortSignal;
}

export interface BackendConfig {
  threads?: number;
  batchSize?: number;
  uBatchSize?: number;
  useMmap?: boolean;
  quantization?: string;
  extraOptions?: Record<string, unknown>;
}

export interface IInferenceBackend {
  readonly id: string;
  readonly name: string;
  readonly type: AcceleratorType;
  readonly vendor: ChipsetVendor;
  readonly runtimeName: string;

  /**
   * Initializes the backend driver and verifies runtime/hardware availability.
   * Returns true if the accelerator is fully supported and ready.
   */
  initialize(config?: BackendConfig): Promise<boolean>;

  /**
   * Loads a compatible model onto the accelerator.
   */
  loadModel(modelPath: string, config?: BackendConfig): Promise<boolean>;

  /**
   * Generates tokens from the prompt using the accelerator.
   */
  generateTokens(options: BackendGenerationOptions): Promise<string>;

  /**
   * Unloads the model and releases accelerator memory/contexts.
   */
  unload(): Promise<void>;

  /**
   * Returns current execution telemetry (TTFT, TPS, memory).
   */
  getTelemetry(): BackendTelemetry;

  /**
   * Returns whether the backend hardware is available and supported on this device.
   */
  isAvailable(): boolean;

  /**
   * Returns whether this backend is currently active and model is loaded.
   */
  isReady(): boolean;
}
