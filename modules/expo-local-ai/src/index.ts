import { requireNativeModule } from 'expo-modules-core';
import type { ExpoLocalAiModuleContract } from './ExpoLocalAi.types';

export * from './ExpoLocalAi.types';

let NativeModule: ExpoLocalAiModuleContract | null = null;

try {
  NativeModule = requireNativeModule<ExpoLocalAiModuleContract>('ExpoLocalAi');
} catch (e) {
  // Graceful fallback when running in Expo Go sandbox
  NativeModule = null;
}

export default NativeModule;
