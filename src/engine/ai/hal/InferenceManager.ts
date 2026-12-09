import type {
  IInferenceBackend,
  AcceleratorType,
  BackendGenerationOptions,
  BackendConfig,
  BackendTelemetry,
} from './IInferenceBackend';
import { QualcommNpuBackend } from './QualcommNpuBackend';
import { MediaTekNeuroPilotBackend } from './MediaTekNeuroPilotBackend';
import { GpuBackend } from './GpuBackend';
import { CpuBackend } from './CpuBackend';
import type { ChipsetDetectionResult } from './ChipsetHardwareDetector';
import { Logger } from '../../diagnostics/Logger';

export interface InferenceBackendSelection {
  accelerator: AcceleratorType;
  vendor: string;
  runtime: string;
  model: string;
  quantization: string;
  benchmarkedAt?: number;
}

export class InferenceManager {
  private static instance: InferenceManager | null = null;
  private backends: Map<string, IInferenceBackend> = new Map();
  private activeBackend: IInferenceBackend | null = null;
  private fallbackOrder: AcceleratorType[] = ['NPU', 'GPU', 'CPU'];
  private cachedSelection: InferenceBackendSelection | null = null;

  private constructor() {
    this.registerDefaultBackends();
  }

  public static getInstance(): InferenceManager {
    if (!InferenceManager.instance) {
      InferenceManager.instance = new InferenceManager();
    }
    return InferenceManager.instance;
  }

  private registerDefaultBackends() {
    this.registerBackend(new QualcommNpuBackend(false));
    this.registerBackend(new MediaTekNeuroPilotBackend(false));
    this.registerBackend(new GpuBackend('Vulkan', 'Qualcomm', false));
    this.registerBackend(new CpuBackend(false));
  }

  /**
   * Updates availability flags of registered backends based on hardware scan results.
   */
  public syncHardwareCapabilities(detection: ChipsetDetectionResult) {
    const qcomNpu = this.getBackend('qualcomm-geniex-npu') as QualcommNpuBackend | undefined;
    if (qcomNpu) {
      qcomNpu.setHardwareAvailable(detection.hasHexagonNpu);
    }

    const mtkNpu = this.getBackend('mediatek-neuropilot-npu') as MediaTekNeuroPilotBackend | undefined;
    if (mtkNpu) {
      mtkNpu.setHardwareAvailable(detection.hasMediaTekNeuroPilot);
    }

    const gpu = this.getBackend('llama-cpp-gpu') as GpuBackend | undefined;
    if (gpu) {
      gpu.setHardwareAvailable(detection.hasVulkanGpu || detection.hasOpenClGpu);
    }

    const cpu = this.getBackend('llama-cpp-cpu') as CpuBackend | undefined;
    if (cpu) {
      cpu.setQmxSupported(detection.hasQualcommQmxCpu);
    }
  }

  public registerBackend(backend: IInferenceBackend) {
    this.backends.set(backend.id, backend);
  }

  public getBackend(id: string): IInferenceBackend | undefined {
    return this.backends.get(id);
  }

  public getAllBackends(): IInferenceBackend[] {
    return Array.from(this.backends.values());
  }

  public getActiveBackend(): IInferenceBackend | null {
    return this.activeBackend;
  }

  public setCachedSelection(selection: InferenceBackendSelection | null) {
    this.cachedSelection = selection;
  }

  public getCachedSelection(): InferenceBackendSelection | null {
    return this.cachedSelection;
  }

  /**
   * Selects and initializes the best available backend following the priority order:
   * 1. NPU (Qualcomm Hexagon or MediaTek NeuroPilot)
   * 2. GPU (Vulkan or OpenCL)
   * 3. CPU (ARM NEON / Qualcomm QMX)
   * 
   * NNAPI is strictly excluded as it is deprecated in Android 15.
   */
  public async selectOptimalBackend(
    modelPath: string,
    config?: BackendConfig,
    userPreference?: 'AUTO' | AcceleratorType
  ): Promise<IInferenceBackend> {
    const pref = userPreference || 'AUTO';

    // 1. If user explicitly chose an accelerator type (GPU/NPU/CPU)
    if (pref !== 'AUTO') {
      for (const backend of this.backends.values()) {
        if (backend.type === pref && backend.isAvailable()) {
          const loaded = await backend.loadModel(modelPath, config);
          if (loaded) {
            this.activeBackend = backend;
            return backend;
          }
        }
      }
    }

    // 2. If cached selection exists and backend is available, use it without re-benchmarking
    if (this.cachedSelection) {
      for (const backend of this.backends.values()) {
        if (
          backend.type === this.cachedSelection.accelerator &&
          backend.vendor.toLowerCase() === this.cachedSelection.vendor.toLowerCase() &&
          backend.isAvailable()
        ) {
          const loaded = await backend.loadModel(modelPath, config);
          if (loaded) {
            this.activeBackend = backend;
            return backend;
          }
        }
      }
    }

    // 3. Fallback chain: NPU -> GPU -> CPU
    for (const tier of this.fallbackOrder) {
      for (const backend of this.backends.values()) {
        if (backend.type === tier && backend.isAvailable()) {
          try {
            const ok = await backend.initialize(config);
            if (ok) {
              const loaded = await backend.loadModel(modelPath, config);
              if (loaded) {
                this.activeBackend = backend;
                return backend;
              }
            }
          } catch (err) {
            console.warn(`[InferenceManager] Failed to initialize ${backend.name}:`, err);
          }
        }
      }
    }

    // 4. Guaranteed CPU fallback
    const cpuBackend = Array.from(this.backends.values()).find((b) => b.type === 'CPU') as IInferenceBackend;
    await cpuBackend.initialize(config);
    await cpuBackend.loadModel(modelPath, config);
    this.activeBackend = cpuBackend;
    return cpuBackend;
  }

  /**
   * Generates tokens through active backend with automatic fallback to CPU if failure occurs.
   */
  public async generateTokens(options: BackendGenerationOptions): Promise<string> {
    if (!this.activeBackend) {
      throw new Error('[InferenceManager] No backend loaded. Call selectOptimalBackend first.');
    }

    try {
      return await this.activeBackend.generateTokens(options);
    } catch (primaryError) {
      console.warn(`[InferenceManager] Generation failed on ${this.activeBackend.name}. Initiating fallback to CPU...`, primaryError);
      
      const cpuBackend = Array.from(this.backends.values()).find((b) => b.type === 'CPU');
      if (cpuBackend && this.activeBackend !== cpuBackend) {
        this.activeBackend = cpuBackend;
        await cpuBackend.initialize();
        return await cpuBackend.generateTokens(options);
      }
      throw primaryError;
    }
  }

  public async unloadActiveBackend(): Promise<boolean> {
    if (this.activeBackend) {
      try {
        await this.activeBackend.unload();
      } catch (err) {
        console.warn(`[InferenceManager] Error unloading ${this.activeBackend.name}:`, err);
      } finally {
        this.activeBackend = null;
      }
      // Force native garbage collection in JS engine to prevent memory fragmentation
      const globalWithGc = globalThis as { gc?: () => void };
      if (typeof globalThis !== 'undefined' && typeof globalWithGc.gc === 'function') {
        try {
          globalWithGc.gc();
        } catch (e) {
          Logger.debug('InferenceManager', 'Forced gc failed', {
            error: e instanceof Error ? e.message : String(e),
          });
        }
      }
      return true;
    }
    return false;
  }

  public getTelemetry(): BackendTelemetry | null {
    return this.activeBackend ? this.activeBackend.getTelemetry() : null;
  }
}
