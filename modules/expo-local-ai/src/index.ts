import { requireOptionalNativeModule } from 'expo-modules-core';
import type {
  NativeDeviceProfile,
  NativeRuntimeConditions,
} from './ExpoLocalAi.types';

export * from './ExpoLocalAi.types';

export interface RuntimeInitializeParams {
  modelPath: string;
  backend: string;
  maxNumTokens: number;
  cacheDir?: string | null;
  systemPrompt?: string | null;
}

export interface RuntimeInitializeResult {
  success: boolean;
  loadTimeMs?: number;
  error?: string | null;
}

export interface RuntimeGenerateParams {
  requestId: string;
  prompt: string;
  systemPrompt?: string | null;
  maxTokens?: number;
}

interface ExpoLocalAiNativeModule {
  getDeviceProfileAsync(forceRefresh?: boolean): Promise<NativeDeviceProfile>;
  getRuntimeConditionsAsync(): Promise<NativeRuntimeConditions>;
  clearProfileCacheAsync(): Promise<void>;
  initializeRuntimeAsync?(params: RuntimeInitializeParams): Promise<RuntimeInitializeResult>;
  startGenerationAsync?(params: RuntimeGenerateParams): Promise<void>;
  cancelGenerationAsync?(requestId?: string): Promise<void>;
  unloadRuntimeAsync?(): Promise<boolean | void>;
  initializeIntentClassifierAsync?(modelPath: string): Promise<RuntimeInitializeResult>;
  classifyIntentAsync?(params: {
    wordIds: number[];
    charIds: number[];
    maxWords: number;
    maxCharsPerWord: number;
  }): Promise<number[]>;
  unloadIntentClassifierAsync?(): Promise<boolean>;
  addListener?(
    eventName: string,
    listener: (payload: Record<string, unknown>) => void
  ): { remove: () => void };
}

const NativeModule = requireOptionalNativeModule<ExpoLocalAiNativeModule>('ExpoLocalAi');

export default NativeModule;
