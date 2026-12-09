export interface GpuBackendHealth {
  deviceName: string;
  backend: string;
  modelId: string;
  successfulInferences: number;
  failedInferences: number;
  consecutiveFailures: number;
  lastFailureReason?: string;
  lastFailureAt?: number;
  temporarilyDisabled: boolean;
}

const DEFAULT_FAILURE_THRESHOLD = 2;
const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000;

/**
 * Tracks runtime GPU health per (deviceName, backend, modelId) tuple and acts as
 * a circuit breaker when a GPU backend repeatedly fails during initialization or inference.
 */
export class GpuHealthTracker {
  private static records = new Map<string, GpuBackendHealth>();

  private static makeKey(deviceName: string, backend: string, modelId: string): string {
    return `${deviceName}::${backend}::${modelId}`;
  }

  static getHealth(
    deviceName: string,
    backend: string,
    modelId: string,
    now = Date.now(),
    cooldownMs = DEFAULT_COOLDOWN_MS
  ): GpuBackendHealth {
    const key = this.makeKey(deviceName, backend, modelId);
    const existing = this.records.get(key);
    if (!existing) {
      return {
        deviceName,
        backend,
        modelId,
        successfulInferences: 0,
        failedInferences: 0,
        consecutiveFailures: 0,
        temporarilyDisabled: false,
      };
    }

    if (
      existing.temporarilyDisabled &&
      typeof existing.lastFailureAt === 'number' &&
      now - existing.lastFailureAt >= cooldownMs
    ) {
      const recovered: GpuBackendHealth = {
        ...existing,
        consecutiveFailures: 0,
        temporarilyDisabled: false,
      };
      this.records.set(key, recovered);
      return { ...recovered };
    }

    return { ...existing };
  }

  static isTemporarilyDisabled(
    deviceName: string,
    backend: string,
    modelId: string,
    now = Date.now(),
    cooldownMs = DEFAULT_COOLDOWN_MS
  ): boolean {
    return this.getHealth(deviceName, backend, modelId, now, cooldownMs).temporarilyDisabled;
  }

  static recordSuccess(deviceName: string, backend: string, modelId: string): GpuBackendHealth {
    const key = this.makeKey(deviceName, backend, modelId);
    const prev = this.getHealth(deviceName, backend, modelId);
    const updated: GpuBackendHealth = {
      ...prev,
      successfulInferences: prev.successfulInferences + 1,
      consecutiveFailures: 0,
      temporarilyDisabled: false,
    };
    this.records.set(key, updated);
    return { ...updated };
  }

  static recordFailure(
    deviceName: string,
    backend: string,
    modelId: string,
    reason: string,
    now = Date.now(),
    failureThreshold = DEFAULT_FAILURE_THRESHOLD
  ): GpuBackendHealth {
    const key = this.makeKey(deviceName, backend, modelId);
    const prev = this.getHealth(deviceName, backend, modelId, now);
    const consecutiveFailures = prev.consecutiveFailures + 1;
    const updated: GpuBackendHealth = {
      ...prev,
      failedInferences: prev.failedInferences + 1,
      consecutiveFailures,
      lastFailureReason: reason,
      lastFailureAt: now,
      temporarilyDisabled: consecutiveFailures >= failureThreshold,
    };
    this.records.set(key, updated);
    return { ...updated };
  }

  static resetAll(): void {
    this.records.clear();
  }
}
