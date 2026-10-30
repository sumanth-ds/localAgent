import Constants, { AppOwnership } from 'expo-constants';
import { Platform } from 'react-native';
import type { IModelRuntime } from './IModelRuntime';
import { NativeLlamaRuntime } from './NativeLlamaRuntime';
import { MockSimulationRuntime } from './MockSimulationRuntime';

export const isExpoGo = Constants.appOwnership === AppOwnership.Expo;

// Get the correct model path based on environment
export function getModelPath(): string {
  if (isExpoGo || !Constants.expoConfig?.extra?.eas?.projectId) {
    // Running in Expo Go or without production build
    return '/data/user/0/com.localagent/files/models/qwen2.5-0.5b-instruct-q4_k_m.gguf';
  }
  
  // For production builds, check bundled assets first, then fall back to files dir
  // The model should be bundled in assets/models/ directory
  const bundledPath = Platform.OS === 'android' 
    ? 'models/qwen2.5-0.5b-instruct-q4_k_m.gguf'
    : 'default.gguf';
    
  return bundledPath;
}

export class RuntimeFactory {
  private static instance: IModelRuntime | null = null;

  static getRuntime(): IModelRuntime {
    if (!this.instance) {
      if (isExpoGo) {
        console.log('[RuntimeFactory] Expo Go has no llama.cpp runtime; inference will report unavailable.');
        this.instance = new MockSimulationRuntime();
      } else {
        console.log('[RuntimeFactory] Detected Expo Development Build. Using NativeLlamaRuntime.');
        this.instance = new NativeLlamaRuntime();
      }
    }
    return this.instance;
  }
}
