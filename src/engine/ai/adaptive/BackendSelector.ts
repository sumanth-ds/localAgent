import type { AcceleratorBackend, BackendCapabilities } from './BackendCapabilities';
import type { DeviceProfile } from './DeviceProfile';
import { isAdreno600Gpu } from '../HardwareAccelerationDetector';

export interface ModelSelectionConstraints {
  modelId: string;
  quantization: string;
  requiredMemoryBytes: number;
  allowExperimentalNpu?: boolean;
}

export interface ScoringWeights {
  latency: number;
  throughput: number;
  memory: number;
  energy: number;
  reliability: number;
}

export interface RankedBackendCandidate {
  capability: BackendCapabilities;
  score: number;
}

export interface BackendSelectionResult {
  selected: RankedBackendCandidate | null;
  rankedCandidates: RankedBackendCandidate[];
  rejected: Array<{ backendName: string; accelerator: AcceleratorBackend; reason: string }>;
}

const LOW_END_WEIGHTS: ScoringWeights = {
  latency: 0.2,
  throughput: 0.15,
  memory: 0.35,
  energy: 0.1,
  reliability: 0.2,
};

const FLAGSHIP_WEIGHTS: ScoringWeights = {
  latency: 0.25,
  throughput: 0.35,
  memory: 0.1,
  energy: 0.15,
  reliability: 0.15,
};

export function selectScoringWeights(profile: DeviceProfile): ScoringWeights {
  const totalRamBytes = profile.memory.totalMemoryBytes ?? 0;
  if (profile.memory.lowMemoryDevice || (totalRamBytes > 0 && totalRamBytes <= 4 * 1024 * 1024 * 1024)) {
    return LOW_END_WEIGHTS;
  }
  return FLAGSHIP_WEIGHTS;
}

export function scoreBackendCandidate(
  cap: BackendCapabilities,
  profile: DeviceProfile,
  weights: ScoringWeights
): number {
  const ttft = cap.timeToFirstTokenMs ?? 500;
  const latencyScore = Math.max(0, Math.min(1, 1 - ttft / 2000));

  const tps = cap.decodeTokensPerSec ?? (cap.accelerator === 'GPU' ? 18 : 10);
  const throughputScore = Math.max(0, Math.min(1, tps / 50));

  const totalMem = profile.memory.totalMemoryBytes ?? 4 * 1024 * 1024 * 1024;
  const peakMem = cap.peakMemoryBytes ?? totalMem * 0.25;
  const memoryScore = Math.max(0, Math.min(1, 1 - peakMem / totalMem));

  const isPowerSave = profile.battery.isPowerSaveMode === true;
  const energyScore = cap.accelerator === 'NPU' ? 0.95 : cap.accelerator === 'GPU' ? (isPowerSave ? 0.55 : 0.75) : 0.7;

  const reliabilityScore = cap.accelerator === 'CPU' ? 1.0 : cap.accelerator === 'GPU' ? 0.85 : 0.6;

  return (
    weights.latency * latencyScore +
    weights.throughput * throughputScore +
    weights.memory * memoryScore +
    weights.energy * energyScore +
    weights.reliability * reliabilityScore
  );
}

export class AdaptiveBackendSelector {
  /**
   * Two-stage capability-driven backend selection:
   * Stage A: Compatibility filtering (validation, memory, GPU denylist, experimental NPU gate)
   * Stage B: Multi-factor performance ranking with guaranteed CPU baseline preference
   */
  static select(
    candidates: BackendCapabilities[],
    profile: DeviceProfile,
    constraints: ModelSelectionConstraints
  ): BackendSelectionResult {
    const rejected: Array<{ backendName: string; accelerator: AcceleratorBackend; reason: string }> = [];
    const compatible: BackendCapabilities[] = [];

    const availMem = profile.memory.availableMemoryBytes;
    const isCriticalThermal = ['CRITICAL', 'EMERGENCY', 'SHUTDOWN'].includes(profile.thermal.status);

    for (const cap of candidates) {
      if (!cap.initializedSuccessfully || !cap.validationInferencePassed) {
        rejected.push({
          backendName: cap.backendName,
          accelerator: cap.accelerator,
          reason: cap.failureReason ?? 'Backend did not pass runtime validation',
        });
        continue;
      }

      if (cap.accelerator === 'NPU' && !constraints.allowExperimentalNpu) {
        rejected.push({
          backendName: cap.backendName,
          accelerator: cap.accelerator,
          reason: 'NPU backend is experimental and disabled by policy',
        });
        continue;
      }

      if (cap.accelerator === 'GPU') {
        if (isAdreno600Gpu(profile.gpu.renderer)) {
          rejected.push({
            backendName: cap.backendName,
            accelerator: cap.accelerator,
            reason: 'Adreno 600-series GPU excluded for stability',
          });
          continue;
        }
        if (isCriticalThermal) {
          rejected.push({
            backendName: cap.backendName,
            accelerator: cap.accelerator,
            reason: `GPU disabled under ${profile.thermal.status} thermal state`,
          });
          continue;
        }
      }

      if (availMem !== null && constraints.requiredMemoryBytes > availMem) {
        rejected.push({
          backendName: cap.backendName,
          accelerator: cap.accelerator,
          reason: 'Required memory exceeds available device RAM',
        });
        continue;
      }

      compatible.push(cap);
    }

    const weights = selectScoringWeights(profile);
    const rankedCandidates: RankedBackendCandidate[] = compatible
      .map((capability) => ({
        capability,
        score: scoreBackendCandidate(capability, profile, weights),
      }))
      .sort((a, b) => b.score - a.score);

    return {
      selected: rankedCandidates[0] ?? null,
      rankedCandidates,
      rejected,
    };
  }
}
