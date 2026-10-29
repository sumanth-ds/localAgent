import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';
import { initLlama, type LlamaContext } from 'llama.rn';

export class NativeLlamaRuntime implements IModelRuntime {
  private ready = false;
  private context: LlamaContext | null = null;
  private activeModelPath = '';

  async initialize(modelPath?: string): Promise<boolean> {
    const targetPath = modelPath || '/data/user/0/com.localagent/files/models/qwen2.5-0.5b-instruct-q4_k_m.gguf';
    try {
      this.context = await initLlama({
        model: targetPath,
        n_ctx: 2048,
        n_threads: 4,
        use_mlock: true,
      });
      this.ready = true;
      this.activeModelPath = targetPath;
      return true;
    } catch (e) {
      console.warn('[NativeLlamaRuntime] Model init:', e);
      this.ready = false;
      return false;
    }
  }

  async generate(prompt: string, options: ModelRuntimeOptions): Promise<string> {
    if (!this.ready || !this.context) {
      const err = 'Local AI model is not available. Check model installation and runtime initialization in Model Settings.';
      if (options.onComplete) options.onComplete(err);
      throw new Error(err);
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
}
