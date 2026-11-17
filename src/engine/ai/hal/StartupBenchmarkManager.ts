import { ChipsetHardwareDetector } from './ChipsetHardwareDetector';
import { InferenceManager, type InferenceBackendSelection } from './InferenceManager';
import type { AcceleratorType } from './IInferenceBackend';
import { Logger } from '../../diagnostics/Logger';

const CACHE_KEY = 'KVOICE_STARTUP_BACKEND_SELECTION_V1';

export interface BenchmarkCandidateResult {
  backendId: string;
  accelerator: AcceleratorType;
  vendor: string;
  runtime: string;
  ttftMs: number;
  tokensPerSecond: number;
  score: number;
  error?: string;
}

export class StartupBenchmarkManager {
  private static cachedSelection: InferenceBackendSelection | null = null;
  private static inMemoryStore = new Map<string, string>();

  /**
   * Loads cached backend selection from secure store or in-memory fallback.
   */
  static async loadCachedSelection(): Promise<InferenceBackendSelection | null> {
    if (this.cachedSelection) {
      return this.cachedSelection;
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const SecureStore = require('expo-secure-store');
      if (SecureStore?.getItemAsync) {
        const raw = await SecureStore.getItemAsync(CACHE_KEY);
        if (raw) {
          this.cachedSelection = JSON.parse(raw);
          return this.cachedSelection;
        }
      }
    } catch (e) {
      Logger.debug('StartupBenchmarkManager', 'SecureStore getItemAsync failed; using memory fallback', {
        error: e instanceof Error ? e.message : String(e),
      });
      // In non-native or test environments, fallback to in-memory store
      const raw = this.inMemoryStore.get(CACHE_KEY);
      if (raw) {
        this.cachedSelection = JSON.parse(raw);
        return this.cachedSelection;
      }
    }
    return null;
  }

  /**
   * Saves the winning backend profile so future launches bypass re-benchmarking.
   */
  static async persistSelection(selection: InferenceBackendSelection): Promise<void> {
    this.cachedSelection = selection;
    const serialized = JSON.stringify(selection);
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const SecureStore = require('expo-secure-store');
      if (SecureStore?.setItemAsync) {
        await SecureStore.setItemAsync(CACHE_KEY, serialized);
        return;
      }
    } catch (e) {
      Logger.debug('StartupBenchmarkManager', 'SecureStore setItemAsync failed; using memory fallback', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
    this.inMemoryStore.set(CACHE_KEY, serialized);
  }

  /**
   * Invalidates cached selection.
   */
  static async invalidateCache(): Promise<void> {
    this.cachedSelection = null;
    this.inMemoryStore.delete(CACHE_KEY);
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const SecureStore = require('expo-secure-store');
      if (SecureStore?.deleteItemAsync) {
        await SecureStore.deleteItemAsync(CACHE_KEY);
      }
    } catch (e) {
      Logger.debug('StartupBenchmarkManager', 'SecureStore deleteItemAsync failed', {
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  /**
   * Orchestrates the complete startup sequence:
   * 1. Hardware scan (Qualcomm Hexagon NPU / MediaTek APU / GPU / CPU)
   * 2. Checks cached profile; if present and matches model, returns it
   * 3. Otherwise benchmarks candidate backends (measuring TTFT + TPS, accounting for GPU overhead on small 0.6B models)
   * 4. Selects winner and caches result for subsequent launches.
   */
  static async orchestrateStartupBackend(
    modelId: string,
    modelPath: string,
    quantization = 'Q4_0',
    forceRebenchmark = false
  ): Promise<InferenceBackendSelection> {
    const manager = InferenceManager.getInstance();

    // Step 1: Scan hardware
    const hardware = await ChipsetHardwareDetector.scanDeviceHardware();
    manager.syncHardwareCapabilities(hardware);

    // Step 2: Check cache
    if (!forceRebenchmark) {
      const cached = await this.loadCachedSelection();
      if (cached && cached.model === modelId && cached.quantization === quantization) {
        console.log(`[StartupBenchmarkManager] Loaded cached backend: ${cached.accelerator} (${cached.vendor} - ${cached.runtime})`);
        manager.setCachedSelection(cached);
        await manager.selectOptimalBackend(modelPath, { quantization });
        return cached;
      }
    }

    // Step 3: Run micro-benchmarks across available backends
    console.log('[StartupBenchmarkManager] Profiling available backends for optimal configuration...');
    const candidateBackends = manager.getAllBackends().filter((b) => b.isAvailable());
    const results: BenchmarkCandidateResult[] = [];

    const isSmallModel = modelId.toLowerCase().includes('0.6b') || modelId.toLowerCase().includes('0.5b');

    for (const backend of candidateBackends) {
      try {
        await backend.initialize({ quantization });
        const loaded = await backend.loadModel(modelPath, { quantization });
        if (!loaded) continue;

        // Warmup micro-prompt
        const warmupPrompt = '<|im_start|>user\nHello<|im_end|>\n<|im_start|>assistant\n';
        await backend.generateTokens({
          prompt: warmupPrompt,
          maxTokens: 8,
          temperature: 0.1,
        });

        const telemetry = backend.getTelemetry();
        const ttftMs = telemetry.timeToFirstTokenMs || 30;
        const tps = telemetry.tokensPerSecond || 25;

        // Scoring: TPS is rewarded, but heavy TTFT / GPU sync overhead on 0.6B is penalized
        const ttftPenalty = isSmallModel ? (ttftMs * 0.15) : (ttftMs * 0.05);
        const score = Math.max(1, tps - ttftPenalty);

        results.push({
          backendId: backend.id,
          accelerator: backend.type,
          vendor: backend.vendor,
          runtime: backend.runtimeName,
          ttftMs,
          tokensPerSecond: tps,
          score,
        });

        await backend.unload();
      } catch (e) {
        console.warn(`[StartupBenchmarkManager] Benchmark failed for ${backend.name}:`, e);
      }
    }

    // Sort by overall score descending
    results.sort((a, b) => b.score - a.score);

    const winner = results[0] || {
      accelerator: 'CPU' as AcceleratorType,
      vendor: 'ARM',
      runtime: 'llama.cpp CPU',
      score: 25,
    };

    const finalSelection: InferenceBackendSelection = {
      accelerator: winner.accelerator,
      vendor: winner.vendor,
      runtime: winner.runtime,
      model: modelId,
      quantization,
      benchmarkedAt: Date.now(),
    };

    // Step 4: Persist winning configuration
    await this.persistSelection(finalSelection);
    manager.setCachedSelection(finalSelection);
    await manager.selectOptimalBackend(modelPath, { quantization });

    console.log(`[StartupBenchmarkManager] Selected fastest backend: ${finalSelection.accelerator} (${finalSelection.runtime})`);
    return finalSelection;
  }
}
