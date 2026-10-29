import Constants, { AppOwnership } from 'expo-constants';
import type { IModelRuntime } from './IModelRuntime';
import { NativeLlamaRuntime } from './NativeLlamaRuntime';
import { MockSimulationRuntime } from './MockSimulationRuntime';

export const isExpoGo = Constants.appOwnership === AppOwnership.Expo;

export class RuntimeFactory {
  private static instance: IModelRuntime | null = null;

  static getRuntime(): IModelRuntime {
    if (!this.instance) {
      if (isExpoGo) {
        console.log('[RuntimeFactory] Detected Expo Go client. Initializing MockSimulationRuntime.');
        this.instance = new MockSimulationRuntime();
      } else {
        console.log('[RuntimeFactory] Detected Expo Development Build. Initializing NativeLlamaRuntime.');
        this.instance = new NativeLlamaRuntime();
      }
    }
    return this.instance;
  }
}
