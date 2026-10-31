import * as FileSystem from 'expo-file-system/legacy';
import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';
import { initLlama, type LlamaContext } from 'llama.rn';
import { ModelDownloader } from './ModelDownloader';
import { useSettingsStore } from '../../state/useSettingsStore';

export class NativeLlamaRuntime implements IModelRuntime {
  private ready = false;
  private initializing: Promise<boolean> | null = null;
  private context: LlamaContext | null = null;
  private modelAvailable = false;

  async initialize(modelPath?: string): Promise<boolean> {
    if (this.ready && this.context) {
      return true;
    }
    if (this.initializing) {
      return this.initializing;
    }

    const targetPath = modelPath || await this.resolveModelPath();
    const settings = useSettingsStore.getState();
    const threadCount = settings.hardwareTier === 'LOW' ? 2 : settings.hardwareTier === 'HIGH' ? 6 : 4;
    const effectiveThreads = settings.batterySaverThrottling ? Math.max(1, threadCount - 1) : threadCount;
    const contextLength = Math.max(1024, Math.min(8192, settings.contextLength));

    this.initializing = (async () => {
      try {
        console.log('[NativeLlamaRuntime] Initializing llama.rn with model:', targetPath);
        
        this.context = await initLlama({
          model: targetPath,
          n_ctx: contextLength,
          n_threads: effectiveThreads,
          use_mlock: false,
        });
        
        this.ready = true;
        this.modelAvailable = true;
        console.log('[NativeLlamaRuntime] Model initialized successfully!');
        return true;
      } catch (e: any) {
        console.warn('[NativeLlamaRuntime] Model init failed:', e.message);
        
        // Never report a model as ready or return invented answers when loading fails.
        this.ready = false;
        this.context = null;
        this.modelAvailable = false;
        return false;
      } finally {
        this.initializing = null;
      }
    })();

    return this.initializing;
  }

  private async resolveModelPath(): Promise<string> {
    const modelPath = ModelDownloader.getModelPath();
    try {
      const info = await FileSystem.getInfoAsync(modelPath);
      this.modelAvailable = info.exists && (info.size || 0) > 450_000_000;
    } catch {
      this.modelAvailable = false;
    }
    if (!this.modelAvailable) throw new Error('The Qwen model is not installed. Open Settings → AI model and download it first.');
    return modelPath;
  }

  isModelAvailable(): boolean {
    return this.modelAvailable;
  }

  async generate(prompt: string, options: ModelRuntimeOptions): Promise<string> {
    if (!this.ready || !this.context) {
      console.log('[NativeLlamaRuntime] Runtime not ready, auto-initializing...');
      const initialized = await this.initialize();
      if (!initialized || !this.context) {
        throw new Error('Local AI model could not be loaded. Download the model in Settings → AI model, then try again.');
      }
    }

    try {
      const settings = useSettingsStore.getState();
      const tierTokens = settings.hardwareTier === 'LOW' ? 192 : settings.hardwareTier === 'HIGH' ? 512 : 320;
      const configuredTokens = options.maxTokens ?? settings.config.maxTokens ?? tierTokens;
      const maxTokens = settings.batterySaverThrottling ? Math.min(configuredTokens, 160) : configuredTokens;
      const completion = await this.context.completion(
        {
          prompt,
          n_predict: maxTokens,
          temperature: options.temperature ?? settings.config.temperature,
          top_p: options.topP ?? settings.config.topP,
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

  async cancel(): Promise<void> {
    if (this.context) {
      try { await this.context.stopCompletion(); } catch {}
    }
  }

  isReady(): boolean {
    return this.ready && this.context !== null;
  }

  getRuntimeName(): string {
    if (this.modelAvailable && this.context) {
      return 'On-Device llama.cpp ARM64 NEON';
    }
    return 'Local model unavailable';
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
