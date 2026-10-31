import { initLlama, type LlamaContext } from 'llama.rn';
import { ModelDownloader } from './ModelDownloader';
import {
  HardwareAccelerationDetector,
  type HardwareAccelerationType,
  type HardwareBackendOption,
} from './HardwareAccelerationDetector';
import {
  useInferenceTelemetryStore,
  type BackendBenchmarkRecord,
} from '../../state/useInferenceTelemetryStore';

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
    } catch (e: any) {
      console.warn(`[BenchmarkEngine] ${backendOption.name} failed benchmark:`, e.message);
      return {
        backend: backendOption.type,
        name: backendOption.name,
        isStable: false,
        tokensPerSecond: 0,
        timeToFirstTokenMs: 9999,
        totalDurationMs: Date.now() - startTime,
        tokensGenerated: 0,
        error: e.message || 'Initialization or completion failed',
        timestamp: Date.now(),
      };
    } finally {
      if (context) {
        try {
          await context.release();
        } catch {}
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
    store.setBenchmarking(true);

    try {
      let modelPath = modelPathOverride || ModelDownloader.getModelPath();
      const candidates = [
        modelPath,
        '/data/local/tmp/qwen2.5-0.5b-instruct-q4_k_m.gguf',
        '/sdcard/Download/qwen2.5-0.5b-instruct-q4_k_m.gguf',
        '/data/user/0/com.localagent/files/models/qwen2.5-0.5b-instruct-q4_k_m.gguf',
      ];
      for (const p of candidates) {
        try {
          const info = await require('expo-file-system/legacy').getInfoAsync(p);
          if (info.exists && (info.size || 0) > 300_000_000) {
            modelPath = p;
            break;
          }
        } catch {}
      }
      const hardwareInfo = await HardwareAccelerationDetector.detectCapabilities(true);
      const results: Record<string, BackendBenchmarkRecord> = {};

      for (const backend of hardwareInfo.availableBackends) {
        if (!backend.isAvailable) continue;
        const record = await this.benchmarkCandidate(modelPath, backend);
        results[backend.type] = record;
      }

      // Find the stable candidate with the highest tokens per second (and lowest TTFT)
      let fastest: HardwareAccelerationType = 'CPU';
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

      console.log(`[BenchmarkEngine] Fastest measured backend: ${fastest} (${bestTps} t/s)`);
      store.setBenchmarkResults(results, fastest);

      return { results, fastestBackend: fastest };
    } finally {
      useInferenceTelemetryStore.getState().setBenchmarking(false);
    }
  }
}
