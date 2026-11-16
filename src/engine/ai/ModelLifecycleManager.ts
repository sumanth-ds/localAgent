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
    return this.loadedModels.delete(modelId);
  }

  setThermalState(state: ThermalState): void {
    this.currentThermalState = state;
    if (state === 'CRITICAL') {
      // Under critical thermal conditions, evict large LLM models to preserve device health
      for (const [id, model] of this.loadedModels.entries()) {
        if (model.type === 'LLM') {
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
    this.loadedModels.clear();
  }
}
