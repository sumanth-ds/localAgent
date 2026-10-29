import { requireNativeModule } from 'expo-modules-core';
import type { ExpoAgentToolsModuleContract } from './ExpoAgentTools.types';

export * from './ExpoAgentTools.types';

let NativeModule: ExpoAgentToolsModuleContract | null = null;

try {
  NativeModule = requireNativeModule<ExpoAgentToolsModuleContract>('ExpoAgentTools');
} catch (e) {
  NativeModule = null;
}

export default NativeModule;
