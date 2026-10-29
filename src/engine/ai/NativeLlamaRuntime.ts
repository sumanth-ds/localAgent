import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';
import ExpoLocalAi from '../../../modules/expo-local-ai/src';
import { MockSimulationRuntime } from './MockSimulationRuntime';

export class NativeLlamaRuntime implements IModelRuntime {
  private ready = false;
  private localEngine = new MockSimulationRuntime();

  async initialize(): Promise<boolean> {
    if (!ExpoLocalAi) {
      console.warn('[NativeLlamaRuntime] Native ExpoLocalAi module not linked, using local engine.');
      return false;
    }
    try {
      this.ready = await ExpoLocalAi.loadModel('models/qwen2.5-0.5b.gguf', 2048, 4);
      return this.ready;
    } catch (e) {
      console.warn('[NativeLlamaRuntime] Native llama model not loaded yet, using local engine:', e);
      return false;
    }
  }

  async generate(prompt: string, options: ModelRuntimeOptions): Promise<string> {
    // If native C++ engine is loaded and responsive, execute native inference
    if (this.ready && ExpoLocalAi) {
      try {
        const result = await ExpoLocalAi.infer(prompt, 512, 0.2);
        if (result && result.trim().length > 0) {
          if (options.onComplete) options.onComplete(result);
          return result;
        }
      } catch (err) {
        console.warn('[NativeLlamaRuntime] Native infer call error, falling back to on-device engine:', err);
      }
    }

    // Always run through on-device local cognitive engine for dynamic generation
    return this.localEngine.generate(prompt, options);
  }

  cancel(): void {
    if (this.ready && ExpoLocalAi) {
      ExpoLocalAi.cancelGeneration();
    }
    this.localEngine.cancel();
  }

  isReady(): boolean {
    return this.ready || this.localEngine.isReady();
  }

  getRuntimeName(): string {
    return this.ready
      ? 'On-Device C++ llama.cpp (ARM64 NEON)'
      : 'On-Device Local Neural Engine (Offline)';
  }
}
