import * as FileSystem from 'expo-file-system/legacy';
import { initLlama, type LlamaContext } from './LlamaTypes';
import { AvailableModels } from '../../constants/ModelCatalog';
import { ModelDownloader } from './ModelDownloader';
import {
  HardwareAccelerationDetector,
  isLlamaGpuDevice,
  type HardwareAccelerationType,
  type HardwareBackendOption,
  type HardwareDetectionResult,
} from './HardwareAccelerationDetector';
import { resolveDynamicGpuConfig } from './DynamicGpuPolicy';
import { useModelStore } from '../../state/useModelStore';
import {
  useInferenceTelemetryStore,
  type BackendBenchmarkRecord,
} from '../../state/useInferenceTelemetryStore';
import {
  NativeLlamaRuntime,
  validateGpuContextAcceptance,
} from './NativeLlamaRuntime';
import { DeviceCapabilityService } from './DeviceCapabilityService';
import { getRuntimeWorkloadLimits, type RuntimeWorkloadLimits } from './RuntimeWorkloadPolicy';
import { RuntimeFactory } from './RuntimeFactory';

export interface BenchmarkCandidateMeta {
  key: string;
  option: HardwareBackendOption;
  flashAttnType?: 'auto' | 'on' | 'off';
  modelId: string;
  quantization: string;
  contextLength: number;
}

export function buildBenchmarkCandidates(
  hardwareInfo: HardwareDetectionResult,
  modelId: string,
  modelSizeBytes: number | null,
  quantization: string,
  contextLength: number,
  workloadLimits: RuntimeWorkloadLimits
): BenchmarkCandidateMeta[] {
  const candidates: BenchmarkCandidateMeta[] = [];
  const primaryGpuDevice =
    hardwareInfo.detectedDevices.find(
      (d) => isLlamaGpuDevice(d) && d.deviceName === hardwareInfo.gpuDeviceName
    ) ||
    hardwareInfo.detectedDevices.find(isLlamaGpuDevice) ||
    null;

  for (const backend of hardwareInfo.availableBackends) {
    if (!backend.isAvailable) continue;

    if (backend.type === 'GPU') {
      const dynamicGpu = resolveDynamicGpuConfig({
        modelId,
        modelSizeBytes,
        gpuDevice: primaryGpuDevice,
        availableRamMb: hardwareInfo.availableRamMb,
        contextLength,
        workloadLimits,
        cacheTypeK: backend.config.cacheTypeK,
        cacheTypeV: backend.config.cacheTypeV,
      });

      const positiveTiers = dynamicGpu.candidateLayerTiers.filter((layers) => layers > 0);
      if (positiveTiers.length === 0) continue;

      // 1. Primary (full / policy-selected) GPU offload
      const primaryLayers = positiveTiers[0];
      candidates.push({
        key: 'GPU',
        option: {
          ...backend,
          name: `${backend.name} (layers=${primaryLayers})`,
          config: {
            ...backend.config,
            nGpuLayers: primaryLayers,
            batchSize: dynamicGpu.batchSize,
            uBatchSize: dynamicGpu.uBatchSize,
          },
        },
        flashAttnType: dynamicGpu.flashAttnType,
        modelId,
        quantization,
        contextLength,
      });

      // 2. Partial GPU offload (if distinct from primary)
      if (positiveTiers.length > 1) {
        const partialLayers = positiveTiers[1];
        candidates.push({
          key: 'GPU_PARTIAL',
          option: {
            ...backend,
            name: `${backend.name} (partial layers=${partialLayers})`,
            config: {
              ...backend.config,
              nGpuLayers: partialLayers,
              batchSize: dynamicGpu.batchSize,
              uBatchSize: dynamicGpu.uBatchSize,
            },
          },
          flashAttnType: dynamicGpu.flashAttnType,
          modelId,
          quantization,
          contextLength,
        });
      }

      // 3. Reduced batch GPU config (lower memory pressure)
      const reducedBatch = Math.min(dynamicGpu.batchSize, 256);
      const reducedUBatch = Math.min(dynamicGpu.uBatchSize, 128);
      if (reducedBatch < dynamicGpu.batchSize || reducedUBatch < dynamicGpu.uBatchSize) {
        candidates.push({
          key: 'GPU_REDUCED_BATCH',
          option: {
            ...backend,
            name: `${backend.name} (reduced batch=${reducedBatch})`,
            config: {
              ...backend.config,
              nGpuLayers: primaryLayers,
              batchSize: reducedBatch,
              uBatchSize: reducedUBatch,
            },
          },
          flashAttnType: dynamicGpu.flashAttnType,
          modelId,
          quantization,
          contextLength,
        });
      }
      continue;
    }

    candidates.push({
      key: backend.type,
      option: backend,
      modelId,
      quantization,
      contextLength,
    });
  }

  return candidates;
}

export function scoreBenchmarkRecord(record: BackendBenchmarkRecord): number {
  if (!record.isStable || record.tokensPerSecond <= 0) return -1;
  const loadPenalty = (record.loadTimeMs ?? 0) * 0.002;
  const ttftPenalty = record.timeToFirstTokenMs * 0.015;
  return record.tokensPerSecond - ttftPenalty - loadPenalty;
}

export class InferenceBenchmarkEngine {
  /**
   * Benchmarks a single candidate backend configuration.
   */
  static async benchmarkCandidate(
    modelPath: string,
    backendOption: HardwareBackendOption,
    meta?: Partial<BenchmarkCandidateMeta>
  ): Promise<BackendBenchmarkRecord> {
    const startTime = Date.now();
    let context: LlamaContext | null = null;
    let ttftMs = 0;
    let tokensGenerated = 0;
    let firstTokenSeen = false;
    const contextLength = meta?.contextLength ?? 1024;
    const conditionsBefore = await DeviceCapabilityService.fetchRuntimeConditions();

    try {
      console.log(`[BenchmarkEngine] Testing backend: ${backendOption.name}...`);

      const config = backendOption.config;
      const requestedGpuLayers = config.nGpuLayers ?? 0;
      const loadStart = Date.now();
      context = await initLlama({
        model: modelPath,
        n_ctx: contextLength,
        n_threads: config.threads,
        n_gpu_layers: requestedGpuLayers,
        devices: config.devices,
        n_batch: config.batchSize,
        n_ubatch: config.uBatchSize,
        flash_attn_type: meta?.flashAttnType,
        use_mmap: config.useMmap,
        cache_type_k: config.cacheTypeK,
        cache_type_v: config.cacheTypeV,
      });
      const loadTimeMs = Date.now() - loadStart;

      const activeNpu = context.devices?.some((device) =>
        /hexagon|\bhtp\d*\b/i.test(device)
      ) ?? false;
      if (
        backendOption.type === 'GPU' &&
        !validateGpuContextAcceptance(requestedGpuLayers, context.gpu, context.devices)
      ) {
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
      const conditionsAfter = await DeviceCapabilityService.fetchRuntimeConditions();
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
        modelId: meta?.modelId,
        quantization: meta?.quantization,
        deviceName: context.devices?.[0] || config.devices?.[0],
        backendName: backendOption.type,
        requestedGpuLayers,
        actualGpuLayers: null,
        contextLength,
        batchSize: config.batchSize,
        uBatchSize: config.uBatchSize,
        loadTimeMs,
        thermalBefore: conditionsBefore.thermalStatus,
        thermalAfter: conditionsAfter.thermalStatus,
      };

      console.log(
        `[BenchmarkEngine] ${backendOption.type} result: ${record.tokensPerSecond} t/s, TTFT: ${record.timeToFirstTokenMs}ms, load: ${loadTimeMs}ms`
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
        modelId: meta?.modelId,
        quantization: meta?.quantization,
        deviceName: backendOption.config.devices?.[0],
        backendName: backendOption.type,
        requestedGpuLayers: backendOption.config.nGpuLayers ?? 0,
        actualGpuLayers: null,
        contextLength,
        batchSize: backendOption.config.batchSize,
        uBatchSize: backendOption.config.uBatchSize,
        thermalBefore: conditionsBefore.thermalStatus,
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
      const modelMeta = AvailableModels.find(
        (model) => ModelDownloader.getModelPath(model.id) === modelPathOverride
      );
      const modelId = modelMeta?.id ?? activeModelId;
      const quantization =
        modelMeta?.quantization ??
        AvailableModels.find((m) => m.id === activeModelId)?.quantization ??
        'Q4_K_M';
      const modelPath = modelPathOverride || ModelDownloader.getModelPath(activeModelId);
      const modelInfo = await FileSystem.getInfoAsync(modelPath);
      if (!modelInfo.exists || !modelInfo.size) {
        throw new Error('Download a local model before benchmarking inference backends.');
      }
      const hardwareInfo = await HardwareAccelerationDetector.detectCapabilities(true);
      const candidates = buildBenchmarkCandidates(
        hardwareInfo,
        modelId,
        modelInfo.size,
        quantization,
        1024,
        workloadLimits
      );
      const results: Record<string, BackendBenchmarkRecord> = {};

      for (const candidate of candidates) {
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
        const record = await this.benchmarkCandidate(modelPath, candidate.option, candidate);
        results[candidate.key] = record;
      }

      // Score candidates accounting for TPS, TTFT, and model load latency
      let fastest: HardwareAccelerationType | null = null;
      let bestScore = -1;

      for (const record of Object.values(results)) {
        const score = scoreBenchmarkRecord(record);
        if (score > bestScore) {
          bestScore = score;
          fastest = record.backend;
        }
      }

      store.setBenchmarkResults(results, fastest, modelId);
      if (!fastest) {
        throw new Error('No available backend completed a valid inference benchmark.');
      }

      console.log(
        `[BenchmarkEngine] Fastest measured backend: ${fastest} (score=${bestScore.toFixed(1)})`
      );

      return { results, fastestBackend: fastest };
    } finally {
      useInferenceTelemetryStore.getState().setBenchmarking(false);
    }
  }
}
