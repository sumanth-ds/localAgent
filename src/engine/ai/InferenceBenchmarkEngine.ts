import * as FileSystem from 'expo-file-system/legacy';
import { initLlama, type LlamaContext } from 'llama.rn';
import { AvailableModels } from '../../constants/ModelCatalog';
import { ModelDownloader } from './ModelDownloader';
import {
  HardwareAccelerationDetector,
  type HardwareAccelerationType,
  type HardwareBackendOption,
} from './HardwareAccelerationDetector';
import { useModelStore } from '../../state/useModelStore';
import {
  useInferenceTelemetryStore,
  type BackendBenchmarkRecord,
} from '../../state/useInferenceTelemetryStore';
import { NativeLlamaRuntime } from './NativeLlamaRuntime';
import { DeviceCapabilityService } from './DeviceCapabilityService';
import { getRuntimeWorkloadLimits } from './RuntimeWorkloadPolicy';
import { RuntimeFactory } from './RuntimeFactory';

export class InferenceBenchmarkEngine {
  /**
   * Benchmarks a single candidate backend configuration.
   */
  static async benchmarkCandidate(
    modelPath: string,
    backendOption: HardwareBackendOption
  ): Promise<BackendBenchmarkRecord> {
    const startTime = Date.now();
    let context: LlamaContext | null = null;
    let ttftMs = 0;
    let tokensGenerated = 0;
    let firstTokenSeen = false;

    try {
      console.log(`[BenchmarkEngine] Testing backend: ${backendOption.name}...`);

      const config = backendOption.config;
      context = await initLlama({
        model: modelPath,
        n_ctx: 1024,
        n_threads: config.threads,
        n_gpu_layers: config.nGpuLayers,
        devices: config.devices,
        n_batch: config.batchSize,
        n_ubatch: config.uBatchSize,
        use_mmap: config.useMmap,
        cache_type_k: config.cacheTypeK,
        cache_type_v: config.cacheTypeV,
      });

      const activeNpu = context.devices?.some((device) =>
        /hexagon|\bhtp\d*\b/i.test(device)
      ) ?? false;
      if (backendOption.type === 'GPU' && !context.gpu) {
        throw new Error(context.reasonNoGPU || 'GPU layer offload was not activated.');
      }
      if (backendOption.type === 'NPU' && !activeNpu) {
        throw new Error('Hexagon did not receive any model layers.');
      }

      const inferenceStartTime = Date.now();
      const prompt = '<|im_start|>user\nCount from 1 to 5 in words:<|im_end|>\n<|im_start|>assistant\n';

      const completion = await context.completion(
        {
          prompt,
          n_predict: 12,
          temperature: 0.1,
        },
        () => {
          if (!firstTokenSeen) {
            firstTokenSeen = true;
            ttftMs = Date.now() - inferenceStartTime;
          }
          tokensGenerated += 1;
        }
      );

      const totalDuration = Date.now() - inferenceStartTime;
      const tps =
        completion.timings?.predicted_per_second ||
        (tokensGenerated > 0 && totalDuration > 0
          ? (tokensGenerated / totalDuration) * 1000
          : 0);

      const record: BackendBenchmarkRecord = {
        backend: backendOption.type,
        name: backendOption.name,
        isStable: true,
        tokensPerSecond: Number(tps.toFixed(1)),
        timeToFirstTokenMs: ttftMs > 0 ? ttftMs : totalDuration,
        totalDurationMs: totalDuration,
        tokensGenerated,
        timestamp: Date.now(),
      };

      console.log(
        `[BenchmarkEngine] ${backendOption.type} result: ${record.tokensPerSecond} t/s, TTFT: ${record.timeToFirstTokenMs}ms`
      );
      return record;
    } catch (e: unknown) {
      const errMsg = e instanceof Error ? e.message : String(e || 'Initialization or completion failed');
      console.warn(`[BenchmarkEngine] ${backendOption.name} failed benchmark:`, errMsg);
      return {
        backend: backendOption.type,
        name: backendOption.name,
        isStable: false,
        tokensPerSecond: 0,
        timeToFirstTokenMs: 9999,
        totalDurationMs: Date.now() - startTime,
        tokensGenerated: 0,
        error: errMsg,
        timestamp: Date.now(),
      };
    } finally {
      if (context) {
        try {
          await context.release();
        } catch (releaseError) {
          console.warn(`[BenchmarkEngine] Could not release ${backendOption.name} context:`, releaseError);
        }
      }
    }
  }

  /**
   * Benchmarks all available hardware acceleration backends (GPU vs NPU vs CPU)
   * on the current device and determines the fastest stable backend.
   */
  static async runFullBenchmark(modelPathOverride?: string): Promise<{
    results: Record<string, BackendBenchmarkRecord>;
    fastestBackend: HardwareAccelerationType;
  }> {
    const store = useInferenceTelemetryStore.getState();
    if (store.isBenchmarking) {
      throw new Error('A backend benchmark is already running.');
    }
    store.setBenchmarking(true);
    store.setBenchmarkResults({}, null, null);

    try {
      const runtime = RuntimeFactory.getRuntime();
      if (runtime instanceof NativeLlamaRuntime && runtime.isInferenceInProgress()) {
        throw new Error('Wait for the current model response to finish before benchmarking.');
      }
      const runtimeConditions = await DeviceCapabilityService.fetchRuntimeConditions();
      const workloadLimits = getRuntimeWorkloadLimits(runtimeConditions, {
        threads: 2,
        contextTokens: 1024,
        generationTokens: 12,
      });
      if (workloadLimits.shouldPauseBenchmark) {
        throw new Error(
          `Benchmark paused to protect the device (${runtimeConditions.thermalStatus.toLowerCase()} thermal status, battery saver, or low battery).`
        );
      }

      const activeModelId = await useModelStore.getState().hydrateActiveModel();
      const modelId =
        AvailableModels.find(
          (model) => ModelDownloader.getModelPath(model.id) === modelPathOverride
        )?.id ?? activeModelId;
      const modelPath = modelPathOverride || ModelDownloader.getModelPath(activeModelId);
      const modelInfo = await FileSystem.getInfoAsync(modelPath);
      if (!modelInfo.exists || !modelInfo.size) {
        throw new Error('Download a local model before benchmarking inference backends.');
      }
      const hardwareInfo = await HardwareAccelerationDetector.detectCapabilities(true);
      const results: Record<string, BackendBenchmarkRecord> = {};

      for (const backend of hardwareInfo.availableBackends) {
        if (!backend.isAvailable) continue;
        const currentConditions = await DeviceCapabilityService.fetchRuntimeConditions();
        const currentLimits = getRuntimeWorkloadLimits(currentConditions, {
          threads: 2,
          contextTokens: 1024,
          generationTokens: 12,
        });
        if (currentLimits.shouldPauseBenchmark) {
          throw new Error(
            `Benchmark stopped to protect the device (${currentConditions.thermalStatus.toLowerCase()} thermal status, battery saver, or low battery).`
          );
        }
        const record = await this.benchmarkCandidate(modelPath, backend);
        results[backend.type] = record;
      }

      // Find the stable candidate with the highest tokens per second (and lowest TTFT)
      let fastest: HardwareAccelerationType | null = null;
      let bestTps = -1;
      let lowestTtft = 99999;

      for (const [type, record] of Object.entries(results)) {
        if (!record.isStable) continue;
        // Prioritize throughput, break ties with TTFT
        if (
          record.tokensPerSecond > bestTps ||
          (Math.abs(record.tokensPerSecond - bestTps) < 0.5 &&
            record.timeToFirstTokenMs < lowestTtft)
        ) {
          bestTps = record.tokensPerSecond;
          lowestTtft = record.timeToFirstTokenMs;
          fastest = type as HardwareAccelerationType;
        }
      }

      store.setBenchmarkResults(results, fastest, modelId);
      if (!fastest) {
        throw new Error('No available backend completed a valid inference benchmark.');
      }

      console.log(`[BenchmarkEngine] Fastest measured backend: ${fastest} (${bestTps} t/s)`);

      return { results, fastestBackend: fastest };
    } finally {
      useInferenceTelemetryStore.getState().setBenchmarking(false);
    }
  }
}
