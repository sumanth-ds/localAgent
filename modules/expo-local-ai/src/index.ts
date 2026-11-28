import { requireOptionalNativeModule } from 'expo-modules-core';
import type {
  NativeDeviceProfile,
  NativeRuntimeConditions,
} from './ExpoLocalAi.types';

export * from './ExpoLocalAi.types';

interface ExpoLocalAiNativeModule {
  getDeviceProfileAsync(forceRefresh?: boolean): Promise<NativeDeviceProfile>;
  getRuntimeConditionsAsync(): Promise<NativeRuntimeConditions>;
  clearProfileCacheAsync(): Promise<void>;
}

const NativeModule = requireOptionalNativeModule<ExpoLocalAiNativeModule>('ExpoLocalAi');

export default NativeModule;
