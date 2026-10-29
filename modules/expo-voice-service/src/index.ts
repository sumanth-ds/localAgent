import { requireNativeModule } from 'expo-modules-core';
import type { ExpoVoiceServiceModuleContract } from './ExpoVoiceService.types';

export * from './ExpoVoiceService.types';

let NativeModule: ExpoVoiceServiceModuleContract | null = null;

try {
  NativeModule = requireNativeModule<ExpoVoiceServiceModuleContract>('ExpoVoiceService');
} catch (e) {
  NativeModule = null;
}

export default NativeModule;
