import type { ThermalStatus } from '../../../../modules/expo-local-ai/src/ExpoLocalAi.types';

export type AdaptivePerformanceTier = 'FULL' | 'BALANCED' | 'CONSERVATIVE' | 'SUSPENDED';

export interface OptimizationSignals {
  thermalStatus: ThermalStatus;
  batteryPercent: number | null;
  isCharging: boolean | null;
  isPowerSaveMode: boolean | null;
  lowMemoryDevice: boolean;
  availableMemoryBytes: number | null;
  isGenerating: boolean;
  timestampMs?: number;
}

export interface AdaptivePolicyDecision {
  tier: AdaptivePerformanceTier;
  maxContextLength: number;
  maxGenerationTokens: number;
  allowGpu: boolean;
  allowNewInference: boolean;
  shouldAbortActive: boolean;
  changed: boolean;
  reason: string;
}

export class OptimizationPolicy {
  private currentTier: AdaptivePerformanceTier = 'FULL';
  private consecutiveDegradedSamples = 0;
  private lastDowngradeAtMs = 0;

  constructor(
    private readonly downgradeSamplesRequired = 2,
    private readonly recoveryCooldownMs = 30_000
  ) {}

  getCurrentTier(): AdaptivePerformanceTier {
    return this.currentTier;
  }

  evaluate(signals: OptimizationSignals): AdaptivePolicyDecision {
    const now = signals.timestampMs ?? Date.now();
    const targetTier = this.computeTargetTier(signals);
    const tierOrder: Record<AdaptivePerformanceTier, number> = {
      FULL: 0,
      BALANCED: 1,
      CONSERVATIVE: 2,
      SUSPENDED: 3,
    };

    let changed = false;
    let reason = 'Steady state';

    // Critical/emergency thermal stops immediately regardless of hysteresis
    if (targetTier === 'SUSPENDED') {
      if (this.currentTier !== 'SUSPENDED') {
        this.currentTier = 'SUSPENDED';
        this.lastDowngradeAtMs = now;
        changed = true;
      }
      this.consecutiveDegradedSamples = 0;
      reason = `Suspended due to ${signals.thermalStatus} thermal state`;
    } else if (signals.isGenerating) {
      // Never switch model/backend tier mid-generation
      reason = 'Generation active; deferring tier transition';
    } else if (tierOrder[targetTier] > tierOrder[this.currentTier]) {
      this.consecutiveDegradedSamples += 1;
      if (this.consecutiveDegradedSamples >= this.downgradeSamplesRequired) {
        this.currentTier = targetTier;
        this.lastDowngradeAtMs = now;
        this.consecutiveDegradedSamples = 0;
        changed = true;
        reason = `Downgraded to ${targetTier} after sustained pressure`;
      } else {
        reason = `Hysteresis sample ${this.consecutiveDegradedSamples}/${this.downgradeSamplesRequired}`;
      }
    } else if (tierOrder[targetTier] < tierOrder[this.currentTier]) {
      this.consecutiveDegradedSamples = 0;
      if (now - this.lastDowngradeAtMs >= this.recoveryCooldownMs) {
        this.currentTier = targetTier;
        changed = true;
        reason = `Recovered to ${targetTier} after cooldown`;
      } else {
        reason = 'In recovery cooldown window';
      }
    } else {
      this.consecutiveDegradedSamples = 0;
    }

    return {
      ...this.tierToLimits(this.currentTier),
      tier: this.currentTier,
      changed,
      reason,
    };
  }

  private computeTargetTier(signals: OptimizationSignals): AdaptivePerformanceTier {
    if (['CRITICAL', 'EMERGENCY', 'SHUTDOWN'].includes(signals.thermalStatus)) {
      return 'SUSPENDED';
    }
    if (signals.thermalStatus === 'SEVERE') {
      return 'CONSERVATIVE';
    }
    const lowBattery =
      signals.batteryPercent !== null &&
      signals.batteryPercent < 15 &&
      signals.isCharging !== true;

    if (
      signals.thermalStatus === 'MODERATE' ||
      signals.isPowerSaveMode === true ||
      lowBattery ||
      signals.lowMemoryDevice
    ) {
      return 'BALANCED';
    }
    return 'FULL';
  }

  private tierToLimits(
    tier: AdaptivePerformanceTier
  ): Omit<AdaptivePolicyDecision, 'tier' | 'changed' | 'reason'> {
    switch (tier) {
      case 'FULL':
        return {
          maxContextLength: 2048,
          maxGenerationTokens: 1024,
          allowGpu: true,
          allowNewInference: true,
          shouldAbortActive: false,
        };
      case 'BALANCED':
        return {
          maxContextLength: 1536,
          maxGenerationTokens: 512,
          allowGpu: true,
          allowNewInference: true,
          shouldAbortActive: false,
        };
      case 'CONSERVATIVE':
        return {
          maxContextLength: 1024,
          maxGenerationTokens: 256,
          allowGpu: false,
          allowNewInference: true,
          shouldAbortActive: false,
        };
      case 'SUSPENDED':
        return {
          maxContextLength: 512,
          maxGenerationTokens: 0,
          allowGpu: false,
          allowNewInference: false,
          shouldAbortActive: true,
        };
    }
  }
}
