export interface KvCacheArchitectureParams {
  numLayers: number;
  numKvHeads: number;
  headDim: number;
  kvPrecisionBytes?: number; // 2 for FP16, 1 for INT8
}

export interface MemoryBudgetInput {
  weightBytes: number;
  contextLength: number;
  kvCacheParams?: KvCacheArchitectureParams;
  runtimeOverheadBytes?: number;
  workspaceBytes?: number;
  applicationBaselineBytes?: number;
}

export interface MemoryBudgetEstimate {
  weightsBytes: number;
  kvCacheBytes: number;
  runtimeBytes: number;
  workspaceBytes: number;
  applicationBytes: number;
  totalRequiredBytes: number;
}

const DEFAULT_RUNTIME_OVERHEAD_BYTES = 160 * 1024 * 1024; // 160 MB
const DEFAULT_WORKSPACE_BYTES = 96 * 1024 * 1024; // 96 MB
// availMem from ActivityManager.MemoryInfo already excludes the running app's current RSS,
// so we keep a modest 64 MB UI/speech headroom instead of double-counting the full app baseline.
const DEFAULT_APP_BASELINE_BYTES = 64 * 1024 * 1024; // 64 MB headroom

export class MemoryEstimator {
  /**
   * Computes M_required = M_weights + M_KV + M_runtime + M_workspace + M_application
   */
  static estimate(input: MemoryBudgetInput): MemoryBudgetEstimate {
    const kvBytes = this.estimateKvCacheBytes(input.contextLength, input.kvCacheParams);
    const runtimeBytes = input.runtimeOverheadBytes ?? DEFAULT_RUNTIME_OVERHEAD_BYTES;
    const workspaceBytes = input.workspaceBytes ?? DEFAULT_WORKSPACE_BYTES;
    const applicationBytes = input.applicationBaselineBytes ?? DEFAULT_APP_BASELINE_BYTES;

    const totalRequiredBytes =
      input.weightBytes + kvBytes + runtimeBytes + workspaceBytes + applicationBytes;

    return {
      weightsBytes: input.weightBytes,
      kvCacheBytes: kvBytes,
      runtimeBytes,
      workspaceBytes,
      applicationBytes,
      totalRequiredBytes,
    };
  }

  static estimateKvCacheBytes(
    contextLength: number,
    params?: KvCacheArchitectureParams
  ): number {
    const safeCtx = Math.max(256, contextLength);
    if (!params) {
      // Conservative fallback: ~64 KB per token for ~0.6B-1B models
      return safeCtx * 64 * 1024;
    }
    const precision = params.kvPrecisionBytes ?? 2;
    // 2 tensors (K and V) * layers * kv_heads * head_dim * precision * seq_len
    return 2 * params.numLayers * params.numKvHeads * params.headDim * precision * safeCtx;
  }

  static fitsAvailableMemory(
    estimate: MemoryBudgetEstimate,
    availableMemoryBytes: number | null,
    safetyMarginRatio = 0.85
  ): boolean {
    if (availableMemoryBytes === null || availableMemoryBytes <= 0) {
      return false;
    }
    return estimate.totalRequiredBytes <= availableMemoryBytes * safetyMarginRatio;
  }
}
