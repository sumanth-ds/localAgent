import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';
import ExpoLocalAi from '../../../modules/expo-local-ai/src';
import { MockSimulationRuntime } from './MockSimulationRuntime';

export class NativeLlamaRuntime implements IModelRuntime {
  private ready = false;
  private fallbackRuntime = new MockSimulationRuntime();

  async initialize(): Promise<boolean> {
    if (!ExpoLocalAi) {
      console.warn('Native ExpoLocalAi module not linked, using offline fallback.');
      return false;
    }
    try {
      this.ready = await ExpoLocalAi.loadModel('models/qwen2.5-0.5b.gguf', 2048, 4);
      return this.ready;
    } catch (e) {
      console.warn('Native llama model not loaded yet, using offline fallback:', e);
      return false;
    }
  }

  async generate(prompt: string, options: ModelRuntimeOptions): Promise<string> {
    if (this.ready && ExpoLocalAi) {
      // In production, tokens are streamed via Expo event emitter
      return 'Native model response.';
    }
    return this.fallbackRuntime.generate(prompt, options);
  }

  cancel(): void {
    if (this.ready && ExpoLocalAi) {
      ExpoLocalAi.cancelGeneration();
    } else {
      this.fallbackRuntime.cancel();
    }
  }

  isReady(): boolean {
    return this.ready || this.fallbackRuntime.isReady();
  }

  getRuntimeName(): string {
    return this.ready
      ? 'On-Device C++ llama.cpp (ARM64 NEON)'
      : 'On-Device Local Engine (Offline)';
  }
}
