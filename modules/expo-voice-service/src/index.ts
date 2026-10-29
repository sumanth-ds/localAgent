import { requireNativeModule, EventEmitter } from 'expo-modules-core';
import type { ExpoVoiceServiceModuleContract } from './ExpoVoiceService.types';

export * from './ExpoVoiceService.types';

let NativeModule: ExpoVoiceServiceModuleContract | null = null;
let eventEmitter: EventEmitter | null = null;

try {
  NativeModule = requireNativeModule<ExpoVoiceServiceModuleContract>('ExpoVoiceService');
  eventEmitter = new EventEmitter(NativeModule as any);
} catch (e) {
  NativeModule = null;
  eventEmitter = null;
}

export { eventEmitter };
export default NativeModule;
