import type { AcceleratorBackend, BackendCapabilities, RuntimeEngineId } from './BackendCapabilities';

export interface RuntimeProbeAdapter {
  readonly runtimeId: RuntimeEngineId;
  readonly backendName: string;
  readonly accelerator: AcceleratorBackend;
  isPackaged(): Promise<boolean>;
  canLoadNativeLibrary(): Promise<boolean>;
  isAcceleratorAvailable(): Promise<boolean>;
  isModelCompatible(modelPath: string, quantization: string): Promise<boolean>;
  initializeTestWorkload(modelPath: string): Promise<boolean>;
  runValidationInference(): Promise<{
    passed: boolean;
    timeToFirstTokenMs?: number;
    prefillTokensPerSec?: number;
    decodeTokensPerSec?: number;
    peakMemoryBytes?: number;
    error?: string;
  }>;
  supportedModels(): string[];
  supportedPrecisions(): string[];
  supportedOperators(): string[];
}

export class CapabilityRegistry {
  private readonly entries = new Map<string, BackendCapabilities>();

  private static makeKey(runtimeId: RuntimeEngineId, accelerator: AcceleratorBackend): string {
    return `${runtimeId}:${accelerator}`;
  }

  register(cap: BackendCapabilities): void {
    this.entries.set(CapabilityRegistry.makeKey(cap.runtimeId, cap.accelerator), cap);
  }

  get(runtimeId: RuntimeEngineId, accelerator: AcceleratorBackend): BackendCapabilities | undefined {
    return this.entries.get(CapabilityRegistry.makeKey(runtimeId, accelerator));
  }

  getAll(): BackendCapabilities[] {
    return Array.from(this.entries.values());
  }

  getValidated(): BackendCapabilities[] {
    return this.getAll().filter(
      (entry) => entry.initializedSuccessfully && entry.validationInferencePassed
    );
  }

  markUnhealthy(runtimeId: RuntimeEngineId, accelerator: AcceleratorBackend, reason: string): void {
    const key = CapabilityRegistry.makeKey(runtimeId, accelerator);
    const existing = this.entries.get(key);
    if (!existing) return;
    this.entries.set(key, {
      ...existing,
      initializedSuccessfully: false,
      validationInferencePassed: false,
      failureReason: reason,
      probedAtMs: Date.now(),
    });
  }

  clear(): void {
    this.entries.clear();
  }

  /**
   * Executes the 7-step runtime probing sequence:
   * 1. Packaged check
   * 2. Native library load check
   * 3. Accelerator availability check
   * 4. Model/quantization compatibility check
   * 5. Small test-workload initialization
   * 6. Validation inference check
   * 7. Record BackendCapabilities
   */
  async probeBackend(
    adapter: RuntimeProbeAdapter,
    modelPath: string,
    quantization: string
  ): Promise<BackendCapabilities> {
    const fail = (reason: string, initialized = false): BackendCapabilities => {
      const result: BackendCapabilities = {
        backendName: adapter.backendName,
        runtimeId: adapter.runtimeId,
        accelerator: adapter.accelerator,
        supportedModels: adapter.supportedModels(),
        supportedPrecisions: adapter.supportedPrecisions(),
        supportedOperators: adapter.supportedOperators(),
        initializedSuccessfully: initialized,
        validationInferencePassed: false,
        failureReason: reason,
        probedAtMs: Date.now(),
      };
      this.register(result);
      return result;
    };

    try {
      if (!(await adapter.isPackaged())) {
        return fail('Runtime package not installed or bundled');
      }
      if (!(await adapter.canLoadNativeLibrary())) {
        return fail('Native runtime library failed to load');
      }
      if (!(await adapter.isAcceleratorAvailable())) {
        return fail(`Accelerator ${adapter.accelerator} unavailable on this device`);
      }
      if (!(await adapter.isModelCompatible(modelPath, quantization))) {
        return fail(`Model incompatible with ${adapter.backendName} (${quantization})`);
      }
      if (!(await adapter.initializeTestWorkload(modelPath))) {
        return fail('Test workload initialization failed');
      }

      const validation = await adapter.runValidationInference();
      if (!validation.passed) {
        return fail(validation.error ?? 'Validation inference failed', true);
      }

      const result: BackendCapabilities = {
        backendName: adapter.backendName,
        runtimeId: adapter.runtimeId,
        accelerator: adapter.accelerator,
        supportedModels: adapter.supportedModels(),
        supportedPrecisions: adapter.supportedPrecisions(),
        supportedOperators: adapter.supportedOperators(),
        initializedSuccessfully: true,
        validationInferencePassed: true,
        timeToFirstTokenMs: validation.timeToFirstTokenMs,
        prefillTokensPerSec: validation.prefillTokensPerSec,
        decodeTokensPerSec: validation.decodeTokensPerSec,
        peakMemoryBytes: validation.peakMemoryBytes,
        probedAtMs: Date.now(),
      };
      this.register(result);
      return result;
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  }
}
