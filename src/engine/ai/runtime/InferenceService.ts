import {
  AdaptiveBackendSelector,
  type BackendSelectionResult,
} from '../adaptive/BackendSelector';
import type { AcceleratorBackend } from '../adaptive/BackendCapabilities';
import { CapabilityRegistry } from '../adaptive/CapabilityRegistry';
import { DeviceProfilerService, type DeviceProfile } from '../adaptive/DeviceProfile';
import { MemoryEstimator } from '../adaptive/MemoryEstimator';
import {
  OptimizationPolicy,
  type AdaptivePolicyDecision,
} from '../adaptive/OptimizationPolicy';
import type { LitertModelInfo } from '../models/LitertModelCatalog';
import { LitertModelManager } from '../models/LitertModelManager';
import type {
  InferenceEvent,
  InferenceRequest,
  InferenceRuntime,
  RuntimeInitializationResult,
} from './InferenceRuntime';

export interface InferenceServiceStatus {
  initialized: boolean;
  activeModelId: string | null;
  activeBackend: AcceleratorBackend | null;
  policyTier: string;
  deviceProfile: DeviceProfile | null;
}

/**
 * Single runtime-agnostic entry point for Layer 1 (Chat, Voice, Tool Calling).
 * Coordinates DeviceProfiler, CapabilityRegistry, BackendSelector, MemoryEstimator,
 * OptimizationPolicy, and single-instance ModelManager.
 */
export class InferenceService {
  private activeBackend: AcceleratorBackend | null = null;
  private lastProfile: DeviceProfile | null = null;
  private inFlightPrepare: {
    modelId: string;
    promise: Promise<RuntimeInitializationResult>;
  } | null = null;

  constructor(
    private readonly runtime: InferenceRuntime,
    private readonly modelManager: LitertModelManager,
    private readonly registry: CapabilityRegistry = new CapabilityRegistry(),
    private readonly policy: OptimizationPolicy = new OptimizationPolicy()
  ) {}

  getStatus(): InferenceServiceStatus {
    return {
      initialized: this.runtime.isReady(),
      activeModelId: this.modelManager.getActiveModelId(),
      activeBackend: this.activeBackend,
      policyTier: this.policy.getCurrentTier(),
      deviceProfile: this.lastProfile,
    };
  }

  async prepareModel(
    model: LitertModelInfo,
    modelPath: string,
    userContextLength?: number
  ): Promise<RuntimeInitializationResult> {
    if (this.modelManager.isModelLoaded(model.id) && this.runtime.isReady()) {
      return {
        success: true,
        runtimeId: this.runtime.capabilities().runtimeId,
        backend: this.activeBackend ?? 'CPU',
        loadTimeMs: 0,
      };
    }

    if (this.inFlightPrepare) {
      if (this.inFlightPrepare.modelId === model.id) {
        return this.inFlightPrepare.promise;
      }
      await this.inFlightPrepare.promise.catch(() => undefined);
    }

    const promise = this.doPrepareModel(model, modelPath, userContextLength).finally(() => {
      if (this.inFlightPrepare?.promise === promise) {
        this.inFlightPrepare = null;
      }
    });
    this.inFlightPrepare = { modelId: model.id, promise };
    return promise;
  }

  private async doPrepareModel(
    model: LitertModelInfo,
    modelPath: string,
    userContextLength?: number
  ): Promise<RuntimeInitializationResult> {
    if (this.modelManager.isModelLoaded(model.id) && this.runtime.isReady()) {
      return {
        success: true,
        runtimeId: this.runtime.capabilities().runtimeId,
        backend: this.activeBackend ?? 'CPU',
        loadTimeMs: 0,
      };
    }

    const profile = await DeviceProfilerService.getProfile();
    this.lastProfile = profile;

    const decision = this.evaluatePolicy(profile, false);
    if (!decision.allowNewInference) {
      return {
        success: false,
        runtimeId: this.runtime.capabilities().runtimeId,
        backend: 'CPU',
        loadTimeMs: 0,
        error: decision.reason,
      };
    }

    const contextLength = Math.min(
      model.contextLength,
      decision.maxContextLength,
      userContextLength && userContextLength > 0 ? userContextLength : decision.maxContextLength
    );
    const memEstimate = MemoryEstimator.estimate({
      weightBytes: model.sizeBytes,
      contextLength,
      kvCacheParams: model.kvCacheParams,
    });

    if (
      profile.memory.availableMemoryBytes !== null &&
      !MemoryEstimator.fitsAvailableMemory(memEstimate, profile.memory.availableMemoryBytes)
    ) {
      return {
        success: false,
        runtimeId: this.runtime.capabilities().runtimeId,
        backend: 'CPU',
        loadTimeMs: 0,
        error: `Model ${model.id} requires ~${Math.round(memEstimate.totalRequiredBytes / 1e6)}MB, exceeding available RAM`,
      };
    }

    const selection: BackendSelectionResult = AdaptiveBackendSelector.select(
      this.registry.getValidated(),
      profile,
      {
        modelId: model.id,
        quantization: model.quantization,
        requiredMemoryBytes: memEstimate.totalRequiredBytes,
        allowExperimentalNpu: false,
      }
    );

    const candidateOrder: AcceleratorBackend[] = selection.rankedCandidates.map(
      (c) => c.capability.accelerator
    );
    if (candidateOrder.length === 0) {
      if (decision.allowGpu) {
        candidateOrder.push('GPU');
      }
      candidateOrder.push('CPU');
    } else if (!candidateOrder.includes('CPU')) {
      candidateOrder.push('CPU');
    }

    if (!this.modelManager.beginLoad(model.id)) {
      return {
        success: false,
        runtimeId: this.runtime.capabilities().runtimeId,
        backend: 'CPU',
        loadTimeMs: 0,
        error: `Cannot load model while lifecycle state is ${this.modelManager.getState()}`,
      };
    }

    let lastBackendError: string | undefined;
    for (const backend of candidateOrder) {
      if (backend === 'GPU' && !decision.allowGpu) continue;
      const initResult = await this.runtime.initialize({
        modelId: model.id,
        modelPath,
        backend,
        contextLength,
      });

      if (initResult.success) {
        this.activeBackend = backend;
        this.modelManager.markReady(model.id);
        return initResult;
      }

      lastBackendError = initResult.error ?? 'Initialization failed';
      this.registry.markUnhealthy(
        this.runtime.capabilities().runtimeId,
        backend,
        lastBackendError
      );
    }

    this.modelManager.markLoadFailed();
    return {
      success: false,
      runtimeId: this.runtime.capabilities().runtimeId,
      backend: 'CPU',
      loadTimeMs: 0,
      error: lastBackendError
        ? `All compatible backends failed to initialize: ${lastBackendError}`
        : 'All compatible backends (including CPU fallback) failed to initialize',
    };
  }

  async *generate(request: InferenceRequest): AsyncIterable<InferenceEvent> {
    if (!this.modelManager.beginInference()) {
      yield {
        type: 'error',
        requestId: request.requestId,
        error: `Model is not ready (state=${this.modelManager.getState()})`,
      };
      return;
    }

    try {
      for await (const event of this.runtime.generate(request)) {
        yield event;
      }
    } finally {
      this.modelManager.endInference();
    }
  }

  async unloadIfIdle(): Promise<boolean> {
    if (!this.modelManager.beginUnload()) {
      return false;
    }
    try {
      await this.runtime.unload();
      this.activeBackend = null;
      return true;
    } finally {
      this.modelManager.completeUnload();
    }
  }

  private evaluatePolicy(profile: DeviceProfile, isGenerating: boolean): AdaptivePolicyDecision {
    return this.policy.evaluate({
      thermalStatus: profile.thermal.status,
      batteryPercent: profile.battery.levelPercent,
      isCharging: profile.battery.isCharging,
      isPowerSaveMode: profile.battery.isPowerSaveMode,
      lowMemoryDevice: profile.memory.lowMemoryDevice,
      availableMemoryBytes: profile.memory.availableMemoryBytes,
      isGenerating,
    });
  }
}
