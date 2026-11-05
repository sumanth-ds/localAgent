import Constants, { AppOwnership } from 'expo-constants';
import type { IModelRuntime } from './IModelRuntime';
import { NativeLlamaRuntime } from './NativeLlamaRuntime';
import { UnavailableModelRuntime } from './UnavailableModelRuntime';
import { ModelDownloader, PRIMARY_MODEL_ID } from './ModelDownloader';

export const isExpoGo = Constants.appOwnership === AppOwnership.Expo;

export function getModelPath(modelId = PRIMARY_MODEL_ID): string {
  return ModelDownloader.getModelPath(modelId);
}

export class RuntimeFactory {
  private static instance: IModelRuntime | null = null;

  static getRuntime(): IModelRuntime {
    if (!this.instance) {
      if (isExpoGo) {
        console.log('[RuntimeFactory] Expo Go has no llama.cpp runtime; inference will report unavailable.');
        this.instance = new UnavailableModelRuntime();
      } else {
        console.log('[RuntimeFactory] Detected Expo Development Build. Using NativeLlamaRuntime.');
        this.instance = new NativeLlamaRuntime();
      }
    }
    return this.instance;
  }
}
