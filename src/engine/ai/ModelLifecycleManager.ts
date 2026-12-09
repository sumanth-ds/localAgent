/**
 * Hardware-Aware Model Lifecycle & Resource Manager (Subsystem 3 & 4).
 *
 * Implements ARC-007 and ARC-010:
 * - Tracks loaded AI models (LLM, STT, TTS) and total active memory consumption.
 * - Enforces device memory budget (e.g., 2500 MB max for models) to prevent OOM.
 * - Evicts non-critical models under thermal throttling or low-memory alerts.
 */

export interface LoadedModelInfo {
  modelId: string;
  type: 'LLM' | 'STT' | 'TTS';
  memoryMb: number;
  loadedAt: number;
  lastUsedAt: number;
}

export type ThermalState = 'NORMAL' | 'LIGHT' | 'MODERATE' | 'SEVERE' | 'CRITICAL';

export class ModelLifecycleManager {
  private static instance: ModelLifecycleManager;
  private readonly maxMemoryBudgetMb: number;
  private loadedModels = new Map<string, LoadedModelInfo>();
  private unloadHooks = new Map<string, () => Promise<void> | void>();
  private currentThermalState: ThermalState = 'NORMAL';

  constructor(maxMemoryBudgetMb = 1200) {
    this.maxMemoryBudgetMb = maxMemoryBudgetMb;
  }

  static getInstance(): ModelLifecycleManager {
    if (!ModelLifecycleManager.instance) {
      ModelLifecycleManager.instance = new ModelLifecycleManager();
    }
    return ModelLifecycleManager.instance;
  }

  registerUnloadHook(modelId: string, hook: () => Promise<void> | void): void {
    this.unloadHooks.set(modelId, hook);
  }

  unregisterUnloadHook(modelId: string): void {
    this.unloadHooks.delete(modelId);
  }

  getTotalMemoryUsedMb(): number {
    let total = 0;
    for (const model of this.loadedModels.values()) {
      total += model.memoryMb;
    }
    return total;
  }

  canLoadModel(estimatedMemoryMb: number): boolean {
    if (this.currentThermalState === 'CRITICAL' || this.currentThermalState === 'SEVERE') {
      return false;
    }
    return this.getTotalMemoryUsedMb() + estimatedMemoryMb <= this.maxMemoryBudgetMb;
  }

  registerLoadedModel(modelId: string, type: LoadedModelInfo['type'], memoryMb: number): boolean {
    // If model is already registered, remove previous allocation to avoid double-counting
    if (this.loadedModels.has(modelId)) {
      this.loadedModels.delete(modelId);
    }

    // If loading exceeds budget, attempt to evict least-recently used models of lower priority
    while (this.getTotalMemoryUsedMb() + memoryMb > this.maxMemoryBudgetMb) {
      const evicted = this.evictLruModel(type);
      if (!evicted) {
        return false; // Unable to satisfy memory budget
      }
    }

    this.loadedModels.set(modelId, {
      modelId,
      type,
      memoryMb,
      loadedAt: Date.now(),
      lastUsedAt: Date.now(),
    });
    return true;
  }

  markModelUsed(modelId: string): void {
    const model = this.loadedModels.get(modelId);
    if (model) {
      model.lastUsedAt = Date.now();
    }
  }

  unloadModel(modelId: string): boolean {
    const hook = this.unloadHooks.get(modelId);
    this.unloadHooks.delete(modelId);
    const removed = this.loadedModels.delete(modelId);
    if (hook) {
      try {
        const result = hook();
        if (result instanceof Promise) {
          result.catch((e) => {
            console.warn(`[ModelLifecycleManager] Async error in unload hook for ${modelId}:`, e);
          });
        }
      } catch (e) {
        console.warn(`[ModelLifecycleManager] Error running unload hook for ${modelId}:`, e);
      }
    }
    return removed;
  }

  setThermalState(state: ThermalState): void {
    this.currentThermalState = state;
    if (state === 'CRITICAL') {
      // Under critical thermal conditions, evict large LLM models to preserve device health
      for (const [id, model] of Array.from(this.loadedModels.entries())) {
        if (model.type === 'LLM') {
          this.unloadModel(id);
        }
      }
    }
  }

  handleMemoryPressure(pressure: 'MODERATE' | 'CRITICAL' | 'high' | string): void {
    if (pressure === 'CRITICAL' || pressure === 'high') {
      // Under critical memory pressure, evict all loaded models to avoid OS LMK termination
      for (const [id] of Array.from(this.loadedModels.entries())) {
        this.unloadModel(id);
      }
    } else if (pressure === 'MODERATE') {
      // Under moderate memory pressure, evict non-essential models (TTS first)
      for (const [id, model] of Array.from(this.loadedModels.entries())) {
        if (model.type === 'TTS') {
          this.unloadModel(id);
        }
      }
    }
  }

  getLoadedModels(): LoadedModelInfo[] {
    return Array.from(this.loadedModels.values());
  }

  private evictLruModel(protectedType?: LoadedModelInfo['type']): boolean {
    let oldestId: string | null = null;
    let oldestTime = Infinity;

    // First try evicting a model of a different type
    if (protectedType) {
      for (const [id, model] of this.loadedModels.entries()) {
        if (model.type !== protectedType && model.lastUsedAt < oldestTime) {
          oldestTime = model.lastUsedAt;
          oldestId = id;
        }
      }
    }

    // If none found, evict the oldest model of any type
    if (!oldestId) {
      for (const [id, model] of this.loadedModels.entries()) {
        if (model.lastUsedAt < oldestTime) {
          oldestTime = model.lastUsedAt;
          oldestId = id;
        }
      }
    }

    if (oldestId) {
      this.loadedModels.delete(oldestId);
      return true;
    }
    return false;
  }

  clear(): void {
    for (const id of Array.from(this.loadedModels.keys())) {
      this.unloadModel(id);
    }
    this.loadedModels.clear();
    this.unloadHooks.clear();
  }
}
