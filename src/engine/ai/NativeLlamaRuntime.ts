import Constants from 'expo-constants';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';
import { initLlama, type LlamaContext } from 'llama.rn';
import { MockSimulationRuntime } from './MockSimulationRuntime';

const DEFAULT_MODEL = 'qwen2.5-0.5b-instruct-q4_k_m.gguf';

export class NativeLlamaRuntime implements IModelRuntime {
  private ready = false;
  private initializing: Promise<boolean> | null = null;
  private context: LlamaContext | null = null;
  private activeModelPath = '';
  private fallbackRuntime: MockSimulationRuntime | null = null;
  private modelChecked = false;
  private modelAvailable = false;

  async initialize(modelPath?: string): Promise<boolean> {
    if (this.ready && this.context) {
      return true;
    }
    if (this.initializing) {
      return this.initializing;
    }

    // First check if bundled model exists
    if (!this.modelChecked) {
      await this.checkModelAvailability();
      this.modelChecked = true;
    }

    const targetPath = modelPath || await this.resolveModelPath();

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
        this.modelAvailable = true;
        console.log('[NativeLlamaRuntime] Model initialized successfully!');
        return true;
      } catch (e: any) {
        console.warn('[NativeLlamaRuntime] Model init failed:', e.message);
        
        // Try fallback to files directory
        if (!targetPath.includes('assets/')) {
          try {
            const filesDir = `${FileSystem.documentDirectory}models/`;
            const fallbackPath = `${filesDir}${DEFAULT_MODEL}`;
            
            console.log('[NativeLlamaRuntime] Trying fallback path:', fallbackPath);
            
            this.context = await initLlama({
              model: fallbackPath,
              n_ctx: 2048,
              n_threads: 4,
              use_mlock: false,
            });
            
            this.ready = true;
            this.activeModelPath = fallbackPath;
            this.modelAvailable = true;
            console.log('[NativeLlamaRuntime] Model initialized from fallback path!');
            return true;
          } catch (fallbackError: any) {
            console.warn('[NativeLlamaRuntime] Fallback also failed:', fallbackError.message);
          }
        }
        
        // If all else fails, use simulation fallback
        console.warn('[NativeLlamaRuntime] Using cognitive engine fallback due to model unavailability');
        this.fallbackRuntime = new MockSimulationRuntime();
        await this.fallbackRuntime.initialize();
        this.ready = true;
        this.context = null;
        this.modelAvailable = false;
        return true;
      } finally {
        this.initializing = null;
      }
    })();

    return this.initializing;
  }

  private async resolveModelPath(): Promise<string> {
    // Priority 1: Check bundled assets
    if (Platform.OS === 'android') {
      const bundledPath = `assets/models/${DEFAULT_MODEL}`;
      
      // Try to verify bundled asset exists by checking file info
      try {
        const fileInfo = await FileSystem.getInfoAsync(`${FileSystem.bundleDirectory}${DEFAULT_MODEL}`);
        if (fileInfo.exists) {
          console.log('[NativeLlamaRuntime] Using bundled model from assets');
          return bundledPath;
        }
      } catch (e) {
        // Bundle directory check failed, continue to other options
      }
    }

    // Priority 2: Check app's files directory
    const filesDir = `${FileSystem.documentDirectory}models/`;
    try {
      const modelDirInfo = await FileSystem.getInfoAsync(filesDir);
      if (modelDirInfo.exists) {
        const modelPath = `${filesDir}${DEFAULT_MODEL}`;
        const modelInfo = await FileSystem.getInfoAsync(modelPath);
        if (modelInfo.exists) {
          console.log('[NativeLlamaRuntime] Using model from files directory');
          return modelPath;
        }
      }
    } catch (e) {
      console.log('[NativeLlamaRuntime] Files directory check:', e);
    }

    // Priority 3: Check legacy path (for existing installations)
    const legacyPath = `/data/user/0/com.localagent/files/models/${DEFAULT_MODEL}`;
    try {
      const legacyInfo = await FileSystem.getInfoAsync(legacyPath);
      if (legacyInfo.exists) {
        console.log('[NativeLlamaRuntime] Using model from legacy path');
        return legacyPath;
      }
    } catch (e) {
      // Legacy path not accessible
    }

    // Default to bundled path (will fail gracefully if not bundled)
    return `assets/models/${DEFAULT_MODEL}`;
  }

  private async checkModelAvailability(): Promise<void> {
    try {
      const modelPath = await this.resolveModelPath();
      const isBundled = modelPath.startsWith('assets/');
      
      if (isBundled) {
        // Check if model was bundled in the APK
        // This is a best-effort check
        console.log('[NativeLlamaRuntime] Model check: bundled');
      } else {
        // Check file system
        const fileInfo = await FileSystem.getInfoAsync(modelPath);
        this.modelAvailable = fileInfo.exists;
        console.log('[NativeLlamaRuntime] Model available:', this.modelAvailable);
      }
    } catch (e) {
      console.log('[NativeLlamaRuntime] Model availability check failed');
      this.modelAvailable = false;
    }
  }

  isModelAvailable(): boolean {
    return this.modelAvailable;
  }

  async generate(prompt: string, options: ModelRuntimeOptions): Promise<string> {
    if (!this.ready || (!this.context && !this.fallbackRuntime)) {
      console.log('[NativeLlamaRuntime] Runtime not ready, auto-initializing...');
      await this.initialize();
    }

    if (!this.context) {
      console.log('[NativeLlamaRuntime] Running cognitive engine fallback.');
      if (!this.fallbackRuntime) {
        this.fallbackRuntime = new MockSimulationRuntime();
      }
      return await this.fallbackRuntime.generate(prompt, options);
    }

    try {
      const completion = await this.context.completion(
        {
          prompt,
          n_predict: options.maxTokens ?? 256,
          temperature: options.temperature ?? 0.3,
          top_p: options.topP ?? 0.9,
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
    if (this.modelAvailable && this.context) {
      return 'On-Device llama.cpp ARM64 NEON';
    }
    return 'Local Cognitive Engine (Simulation)';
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
