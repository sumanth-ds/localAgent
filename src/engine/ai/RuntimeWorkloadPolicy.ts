export type RuntimeThermalStatus =
  | 'UNKNOWN'
  | 'NORMAL'
  | 'LIGHT'
  | 'MODERATE'
  | 'SEVERE'
  | 'CRITICAL'
  | 'EMERGENCY'
  | 'SHUTDOWN';

export interface RuntimeExecutionConditions {
  thermalStatus: RuntimeThermalStatus;
  batteryPercent: number | null;
  isCharging: boolean | null;
  isPowerSaveMode: boolean | null;
}

export interface RuntimeWorkloadLimits {
  maxThreads: number;
  maxContextTokens: number;
  maxGenerationTokens: number;
  allowGpuOffload: boolean;
  maxGpuLayers: number;
  maxBatchSize: number;
  maxUBatchSize: number;
  allowNewInference: boolean;
  preferEnergyEfficientProfile: boolean;
  shouldStopInference: boolean;
  shouldPauseBenchmark: boolean;
}

export function getRuntimeWorkloadLimits(
  conditions: RuntimeExecutionConditions,
  requested: {
    threads: number;
    contextTokens: number;
    generationTokens: number;
    gpuLayers?: number;
    batchSize?: number;
    uBatchSize?: number;
  }
): RuntimeWorkloadLimits {
  const critical = ['CRITICAL', 'EMERGENCY', 'SHUTDOWN'].includes(conditions.thermalStatus);
  const severe = ['SEVERE', 'CRITICAL', 'EMERGENCY', 'SHUTDOWN'].includes(conditions.thermalStatus);
  const lowBattery =
    conditions.batteryPercent !== null &&
    conditions.batteryPercent < 15 &&
    conditions.isCharging !== true;
  const powerSaver = conditions.isPowerSaveMode === true;
  const moderateOrHigher = [
    'MODERATE',
    'SEVERE',
    'CRITICAL',
    'EMERGENCY',
    'SHUTDOWN',
  ].includes(conditions.thermalStatus);

  let maxThreads = requested.threads;
  let maxContextTokens = requested.contextTokens;
  let maxGenerationTokens = requested.generationTokens;
  let maxGpuLayers = requested.gpuLayers ?? 99;
  let maxBatchSize = requested.batchSize ?? 512;
  let maxUBatchSize = requested.uBatchSize ?? 256;
  let allowGpuOffload = true;

  if (conditions.thermalStatus === 'LIGHT') {
    maxBatchSize = Math.min(maxBatchSize, 384);
    maxUBatchSize = Math.min(maxUBatchSize, 192);
  } else if (conditions.thermalStatus === 'MODERATE') {
    maxThreads = Math.max(1, maxThreads - 1);
    maxContextTokens = Math.min(maxContextTokens, 2048);
    maxGenerationTokens = Math.min(maxGenerationTokens, 512);
    maxBatchSize = Math.min(maxBatchSize, 256);
    maxUBatchSize = Math.min(maxUBatchSize, 128);
    maxGpuLayers = Math.min(maxGpuLayers, 16);
  } else if (severe) {
    maxThreads = Math.min(maxThreads, 2);
    maxContextTokens = Math.min(maxContextTokens, 1536);
    maxGenerationTokens = Math.min(maxGenerationTokens, 256);
    maxBatchSize = Math.min(maxBatchSize, 128);
    maxUBatchSize = Math.min(maxUBatchSize, 64);
    if (critical) {
      allowGpuOffload = false;
      maxGpuLayers = 0;
    }
  }

  // Power Saver / low battery prefer energy-efficient profiles without forcing CPU
  const preferEnergyEfficientProfile = lowBattery || powerSaver;
  if (preferEnergyEfficientProfile) {
    maxThreads = Math.max(1, maxThreads - 1);
    maxGenerationTokens = Math.min(maxGenerationTokens, 256);
    maxBatchSize = Math.min(maxBatchSize, 256);
    maxUBatchSize = Math.min(maxUBatchSize, 128);
  }

  return {
    maxThreads,
    maxContextTokens,
    maxGenerationTokens,
    allowGpuOffload,
    maxGpuLayers,
    maxBatchSize,
    maxUBatchSize,
    allowNewInference: !severe,
    preferEnergyEfficientProfile,
    shouldStopInference: critical,
    shouldPauseBenchmark: severe || lowBattery || powerSaver || moderateOrHigher,
  };
}
