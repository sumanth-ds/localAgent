import Constants, { AppOwnership } from 'expo-constants';
import type { IModelRuntime } from './IModelRuntime';
import { NativeLlamaRuntime } from './NativeLlamaRuntime';
import { UnavailableModelRuntime } from './UnavailableModelRuntime';
import { ModelDownloader, PRIMARY_MODEL_ID } from './ModelDownloader';
import { useLiteRtLmRuntime } from '../../config/featureFlags';
import { AdaptiveModelRuntimeAdapter } from './runtime/AdaptiveModelRuntimeAdapter';

export const isExpoGo = Constants.appOwnership === AppOwnership.Expo;

export function getModelPath(modelId = PRIMARY_MODEL_ID): string {
  return ModelDownloader.getModelPath(modelId);
}

export class RuntimeFactory {
  private static instance: IModelRuntime | null = null;

  static getRuntime(): IModelRuntime {
    if (!this.instance) {
      if (isExpoGo) {
        console.log('[RuntimeFactory] Expo Go has no local LLM runtime; inference will report unavailable.');
        this.instance = new UnavailableModelRuntime();
      } else if (useLiteRtLmRuntime) {
        console.log('[RuntimeFactory] Using LiteRT-LM AdaptiveModelRuntimeAdapter.');
        this.instance = new AdaptiveModelRuntimeAdapter();
      } else {
        console.log('[RuntimeFactory] Detected Expo Development Build. Using NativeLlamaRuntime.');
        this.instance = new NativeLlamaRuntime();
      }
    }
    return this.instance;
  }
}
