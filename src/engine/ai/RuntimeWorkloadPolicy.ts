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
  shouldStopInference: boolean;
  shouldPauseBenchmark: boolean;
}

export function getRuntimeWorkloadLimits(
  conditions: RuntimeExecutionConditions,
  requested: {
    threads: number;
    contextTokens: number;
    generationTokens: number;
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

  if (conditions.thermalStatus === 'MODERATE') {
    maxThreads = Math.max(1, maxThreads - 1);
    maxContextTokens = Math.min(maxContextTokens, 2048);
    maxGenerationTokens = Math.min(maxGenerationTokens, 512);
  } else if (severe) {
    maxThreads = Math.min(maxThreads, 2);
    maxContextTokens = Math.min(maxContextTokens, 1536);
    maxGenerationTokens = Math.min(maxGenerationTokens, 256);
  }

  if (lowBattery || powerSaver) {
    maxThreads = Math.max(1, maxThreads - 1);
    maxGenerationTokens = Math.min(maxGenerationTokens, 256);
  }

  return {
    maxThreads,
    maxContextTokens,
    maxGenerationTokens,
    shouldStopInference: critical,
    shouldPauseBenchmark: severe || lowBattery || powerSaver || moderateOrHigher,
  };
}
