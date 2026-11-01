import * as FileSystem from 'expo-file-system/legacy';
import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';
import { initLlama, type LlamaContext } from 'llama.rn';
import { ModelDownloader } from './ModelDownloader';
import { useSettingsStore } from '../../state/useSettingsStore';
import {
  HardwareAccelerationDetector,
  type HardwareAccelerationType,
  type HardwareBackendOption,
} from './HardwareAccelerationDetector';
import { useInferenceTelemetryStore } from '../../state/useInferenceTelemetryStore';

export class NativeLlamaRuntime implements IModelRuntime {
  private ready = false;
  private initializing: Promise<boolean> | null = null;
  private context: LlamaContext | null = null;
  private modelAvailable = false;
  private activeBackend: HardwareAccelerationType = 'CPU';
  private activeBackendName = 'CPU Vector Engine (ARM NEON)';
  private isGenerating = false;

  async initialize(modelPath?: string): Promise<boolean> {
    if (this.ready && this.context) {
      return true;
    }
    if (this.initializing) {
      return this.initializing;
    }

    const targetPath = modelPath || (await this.resolveModelPath());
    const settings = useSettingsStore.getState();
    const telemetryStore = useInferenceTelemetryStore.getState();

    this.initializing = (async () => {
      try {
        console.log('[NativeLlamaRuntime] Detecting hardware acceleration capabilities...');
        const hwInfo = await HardwareAccelerationDetector.detectCapabilities();

        // 1. Determine preferred backend: User Override -> Benchmark Winner -> Hardware Detector
        let targetBackendType: HardwareAccelerationType = hwInfo.recommendedBackend;
        const userPref = telemetryStore.userPreference;
        const benchmarkWinner = telemetryStore.fastestBenchmarkedBackend;

        if (userPref !== 'AUTO') {
          targetBackendType = userPref;
        } else if (benchmarkWinner) {
          targetBackendType = benchmarkWinner;
        }

        console.log(
          `[NativeLlamaRuntime] Attempting initialization with target backend: ${targetBackendType}`
        );

        // 2. Hardware initialization hierarchy with automatic fallback:
        // GPU/NPU -> Android hardware acceleration -> CPU vector fallback
        const candidateBackends = this.buildFallbackChain(targetBackendType, hwInfo.availableBackends);

        let initializedContext: LlamaContext | null = null;
        let successfulBackend: HardwareBackendOption | null = null;
        let lastInitError: string | null = null;

        for (const candidate of candidateBackends) {
          try {
            console.log(`[NativeLlamaRuntime] Trying candidate: ${candidate.name}...`);
            const config = candidate.config;

            // Apply battery saver or low memory constraints
            const effectiveThreads = settings.batterySaverThrottling
              ? Math.max(1, config.threads - 1)
              : config.threads;
            const contextLength = Math.max(
              1024,
              Math.min(hwInfo.isLowMemory ? 1536 : 4096, settings.contextLength)
            );

            initializedContext = await initLlama({
              model: targetPath,
              n_ctx: contextLength,
              n_threads: effectiveThreads,
              n_gpu_layers: candidate.type === 'GPU' ? (config.nGpuLayers ?? 99) : 0,
              devices: candidate.config.devices,
              n_batch: config.batchSize,
              n_ubatch: config.uBatchSize,
              use_mmap: config.useMmap,
              use_mlock: false, // Prevent OOM crashes on mobile
              cache_type_k: config.cacheTypeK,
              cache_type_v: config.cacheTypeV,
            });

            successfulBackend = candidate;
            console.log(`[NativeLlamaRuntime] Successfully initialized on ${candidate.name}!`);
            break;
          } catch (initErr: any) {
            lastInitError = initErr?.message || String(initErr);
            console.warn(
              `[NativeLlamaRuntime] ${candidate.name} unavailable (${lastInitError}), testing fallback...`
            );
            telemetryStore.recordFallback(
              candidate.type,
              'NEXT_CANDIDATE',
              lastInitError || 'Init failed'
            );
          }
        }

        if (!initializedContext || !successfulBackend) {
          throw new Error(
            `All hardware acceleration backends failed to initialize. Last error: ${lastInitError}`
          );
        }

        this.context = initializedContext;
        this.activeBackend = successfulBackend.type;
        this.activeBackendName = successfulBackend.name;
        this.ready = true;
        this.modelAvailable = true;

        telemetryStore.recordInferenceMetrics(
          this.activeBackend,
          this.activeBackendName,
          0,
          0,
          0,
          0
        );

        return true;
      } catch (e: any) {
        console.warn('[NativeLlamaRuntime] Model init failed completely:', e.message);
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

  /**
   * Builds an ordered chain of candidates starting with the target backend,
   * followed by CPU fallback.
   */
  private buildFallbackChain(
    targetType: HardwareAccelerationType,
    availableBackends: HardwareBackendOption[]
  ): HardwareBackendOption[] {
    const chain: HardwareBackendOption[] = [];
    const target = availableBackends.find((b) => b.type === targetType && b.isAvailable);
    if (target) {
      chain.push(target);
    }

    // Always include CPU as the guaranteed fallback
    const cpu = availableBackends.find((b) => b.type === 'CPU');
    if (cpu && !chain.includes(cpu)) {
      chain.push(cpu);
    }

    return chain.length > 0 ? chain : availableBackends;
  }

  private async resolveModelPath(): Promise<string> {
    const defaultPath = ModelDownloader.getModelPath();
    const candidates = [
      defaultPath,
      '/data/local/tmp/qwen2.5-0.5b-instruct-q4_k_m.gguf',
      '/sdcard/Download/qwen2.5-0.5b-instruct-q4_k_m.gguf',
      '/data/user/0/com.localagent/files/models/qwen2.5-0.5b-instruct-q4_k_m.gguf',
    ];

    for (const path of candidates) {
      try {
        const info = await FileSystem.getInfoAsync(path);
        if (info.exists && (info.size || 0) > 300_000_000) {
          this.modelAvailable = true;
          // If found in a temporary location, try to copy it to the permanent directory
          if (path !== defaultPath) {
            try {
              const destDir = defaultPath.substring(0, defaultPath.lastIndexOf('/') + 1);
              await FileSystem.makeDirectoryAsync(destDir, { intermediates: true });
              await FileSystem.copyAsync({ from: path, to: defaultPath });
              console.log(`[NativeLlamaRuntime] Mirrored model from ${path} to ${defaultPath}`);
              return defaultPath;
            } catch (copyErr) {
              console.log(`[NativeLlamaRuntime] Using direct model path: ${path}`);
              return path;
            }
          }
          return path;
        }
      } catch {}
    }

    this.modelAvailable = false;
    throw new Error(
      'The local GGUF model is not installed. Download it in Settings → AI model or push to device.'
    );
  }

  isModelAvailable(): boolean {
    return this.modelAvailable;
  }

  async generate(prompt: string, options: ModelRuntimeOptions): Promise<string> {
    if (options.signal?.aborted) throw new Error('Inference cancelled.');
    if (!this.ready || !this.context) {
      console.log('[NativeLlamaRuntime] Runtime not ready, auto-initializing...');
      const initialized = await this.initialize();
      if (!initialized || !this.context) {
        throw new Error(
          'Local AI model could not be loaded. Download the model in Settings → AI model, then try again.'
        );
      }
    }

    // Mutex guard to prevent concurrent execution on the single underlying context
    while (this.isGenerating) {
      if (options.signal?.aborted) throw new Error('Inference cancelled.');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (options.signal?.aborted) throw new Error('Inference cancelled.');
    this.isGenerating = true;

    const startTime = Date.now();
    let ttftMs = 0;
    let tokensGenerated = 0;
    let firstTokenSeen = false;
    const abortCompletion = () => {
      if (!this.context) return;
      void this.context.stopCompletion().catch((error: unknown) => {
        console.warn('[NativeLlamaRuntime] Could not stop cancelled inference:', error);
      });
    };
    options.signal?.addEventListener('abort', abortCompletion, { once: true });

    try {
      const settings = useSettingsStore.getState();
      const tierTokens =
        settings.hardwareTier === 'LOW' ? 192 : settings.hardwareTier === 'HIGH' ? 512 : 320;
      const configuredTokens = options.maxTokens ?? settings.config.maxTokens ?? tierTokens;
      const maxTokens = settings.batterySaverThrottling
        ? Math.min(configuredTokens, 160)
        : configuredTokens;

      const completion = await this.context.completion(
        {
          prompt,
          n_predict: maxTokens,
          temperature: options.temperature ?? settings.config.temperature,
          top_p: options.topP ?? settings.config.topP,
        },
        (data) => {
          if (options.signal?.aborted) return;
          if (!firstTokenSeen && data.token) {
            firstTokenSeen = true;
            ttftMs = Date.now() - startTime;
          }
          if (data.token) {
            tokensGenerated += 1;
            if (options.onToken) {
              options.onToken(data.token);
            }
          }
        }
      );

      const totalDuration = Date.now() - startTime;
      const text = completion.text || '';
      const tps =
        completion.timings?.predicted_per_second ||
        (tokensGenerated > 0 && totalDuration > 0
          ? (tokensGenerated / totalDuration) * 1000
          : 0);

      // Record performance telemetry
      useInferenceTelemetryStore
        .getState()
        .recordInferenceMetrics(
          this.activeBackend,
          this.activeBackendName,
          ttftMs > 0 ? ttftMs : totalDuration,
          tps,
          totalDuration,
          tokensGenerated
        );

      if (options.onComplete) {
        options.onComplete(text);
      }
      return text;
    } catch (e: any) {
      if (options.signal?.aborted) throw new Error('Inference cancelled.');
      console.warn(`[NativeLlamaRuntime] Inference error on ${this.activeBackend}:`, e.message);

      // Graceful runtime recovery: if GPU inference fails mid-execution,
      // fallback to CPU and re-run so the user never experiences a failure.
      if (this.activeBackend !== 'CPU') {
        console.log('[NativeLlamaRuntime] Initiating live fallback to CPU vector engine...');
        useInferenceTelemetryStore
          .getState()
          .recordFallback(this.activeBackend, 'CPU', e.message || 'Runtime inference failure');

        try {
          await this.unload();
          useInferenceTelemetryStore.getState().setUserPreference('CPU');
          await this.initialize();

          if (this.context) {
            console.log('[NativeLlamaRuntime] Retrying prompt on CPU fallback...');
            this.isGenerating = false;
            return await this.generate(prompt, options);
          }
        } catch (fallbackErr) {
          console.error('[NativeLlamaRuntime] CPU fallback recovery failed:', fallbackErr);
        }
      }

      throw new Error(`On-device inference failed: ${e.message}`);
    } finally {
      options.signal?.removeEventListener('abort', abortCompletion);
      this.isGenerating = false;
    }
  }

  async cancel(): Promise<void> {
    if (this.context) {
      try {
        await this.context.stopCompletion();
      } catch {}
    }
    this.isGenerating = false;
  }

  isReady(): boolean {
    return this.ready && this.context !== null;
  }

  getRuntimeName(): string {
    if (this.modelAvailable && this.context) {
      return `On-Device ${this.activeBackendName}`;
    }
    return 'Local model unavailable';
  }

  getActiveBackend(): HardwareAccelerationType {
    return this.activeBackend;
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
    this.isGenerating = false;
  }
}
