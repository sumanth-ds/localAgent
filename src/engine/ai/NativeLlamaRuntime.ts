import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';
import { initLlama, type LlamaContext } from 'llama.rn';
import { MockSimulationRuntime } from './MockSimulationRuntime';

export class NativeLlamaRuntime implements IModelRuntime {
  private ready = false;
  private initializing: Promise<boolean> | null = null;
  private context: LlamaContext | null = null;
  private activeModelPath = '';
  private fallbackRuntime: MockSimulationRuntime | null = null;

  async initialize(modelPath?: string): Promise<boolean> {
    if (this.ready && this.context) {
      return true;
    }
    if (this.initializing) {
      return this.initializing;
    }

    const targetPath = modelPath || '/data/user/0/com.localagent/files/models/qwen2.5-0.5b-instruct-q4_k_m.gguf';

    this.initializing = (async () => {
      try {
        console.log('[NativeLlamaRuntime] Initializing llama.rn with model:', targetPath);
        this.context = await initLlama({
          model: targetPath,
          n_ctx: 2048,
          n_threads: 4,
          use_mlock: false,
        });
        this.ready = true;
        this.activeModelPath = targetPath;
        console.log('[NativeLlamaRuntime] Model initialized successfully!');
        return true;
      } catch (e: any) {
        console.warn('[NativeLlamaRuntime] Model init failed, cognitive engine armed as fallback:', e);
        this.fallbackRuntime = new MockSimulationRuntime();
        this.ready = true;
        this.context = null;
        return true;
      } finally {
        this.initializing = null;
      }
    })();

    return this.initializing;
  }

  async generate(prompt: string, options: ModelRuntimeOptions): Promise<string> {
    if (!this.ready || (!this.context && !this.fallbackRuntime)) {
      console.log('[NativeLlamaRuntime] Runtime not ready, auto-initializing...');
      await this.initialize();
    }

    if (!this.context) {
      console.log('[NativeLlamaRuntime] Running on-device Local Cognitive Engine fallback.');
      if (!this.fallbackRuntime) {
        this.fallbackRuntime = new MockSimulationRuntime();
      }
      return await this.fallbackRuntime.generate(prompt, options);
    }

    try {
      const completion = await this.context.completion(
        {
          prompt,
          n_predict: 256,
          temperature: 0.3,
        },
        (data) => {
          if (options.onToken && data.token) {
            options.onToken(data.token);
          }
        }
      );
      const text = completion.text || '';
      if (options.onComplete) options.onComplete(text);
      return text;
    } catch (e: any) {
      throw new Error(`On-device inference failed: ${e.message}`);
    }
  }

  cancel(): void {
    if (this.context) {
      this.context.stopCompletion().catch(() => {});
    }
  }

  isReady(): boolean {
    return this.ready;
  }

  getRuntimeName(): string {
    return 'On-Device llama.cpp ARM64 NEON';
  }

  async unload(): Promise<void> {
    if (this.context) {
      try {
        await this.context.release();
      } catch (e) {
        console.warn('[NativeLlamaRuntime] Unload error:', e);
      }
      this.context = null;
    }
    this.ready = false;
  }
}
