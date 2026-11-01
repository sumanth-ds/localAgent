import type {
  HardwareAccelerationType,
  HardwareBackendOption,
} from './HardwareAccelerationDetector';

export interface BackendSelectionInput {
  modelId: string;
  recommendedBackend: HardwareAccelerationType;
  availableBackends: HardwareBackendOption[];
  userPreference: 'AUTO' | 'GPU' | 'NPU' | 'CPU';
  benchmarkModelId: string | null;
  benchmarkWinner: HardwareAccelerationType | null;
}

export function selectPreferredBackend(input: BackendSelectionInput): HardwareAccelerationType {
  if (input.userPreference !== 'AUTO') return input.userPreference;
  if (
    input.benchmarkWinner &&
    input.benchmarkModelId === input.modelId &&
    input.availableBackends.some(
      (backend) => backend.type === input.benchmarkWinner && backend.isAvailable
    )
  ) {
    return input.benchmarkWinner;
  }
  return input.recommendedBackend;
}
