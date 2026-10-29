import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';
import ExpoLocalAi from '../../../modules/expo-local-ai/src';

export class NativeLlamaRuntime implements IModelRuntime {
  private ready = false;

  async initialize(): Promise<boolean> {
    if (!ExpoLocalAi) {
      console.warn('Native ExpoLocalAi module not linked.');
      return false;
    }
    try {
      this.ready = await ExpoLocalAi.loadModel('models/qwen2.5-0.5b.gguf', 2048, 4);
      return this.ready;
    } catch (e) {
      console.error('Failed to load native llama model:', e);
      return false;
    }
  }

  async generate(prompt: string, options: ModelRuntimeOptions): Promise<string> {
    if (!this.ready || !ExpoLocalAi) {
      throw new Error('Native LLM runtime not initialized.');
    }
    // In production, tokens are streamed via Expo event emitter
    return 'Native model response.';
  }

  cancel(): void {
    ExpoLocalAi?.cancelGeneration();
  }

  isReady(): boolean {
    return this.ready;
  }

  getRuntimeName(): string {
    return 'On-Device C++ llama.cpp (ARM64 NEON)';
  }
}
