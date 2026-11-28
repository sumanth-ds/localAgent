import { DeviceEventEmitter } from 'react-native';
import type { IModelRuntime } from './IModelRuntime';
import type { ModelRuntimeOptions } from '../../types/model';
import { initLlama, type LlamaContext } from './LlamaTypes';
import { ModelDownloader } from './ModelDownloader';
import { ChatResponseStream, cleanChatResponse } from './ChatResponse';
import { AvailableModels } from '../../constants/ModelCatalog';
import { useSettingsStore } from '../../state/useSettingsStore';
import { useModelStore } from '../../state/useModelStore';
import {
  HardwareAccelerationDetector,
  type BackendRuntimeStatus,
  type HardwareAccelerationType,
  type HardwareBackendOption,
  isLlamaGpuDevice,
} from './HardwareAccelerationDetector';
import { resolveDynamicGpuConfig } from './DynamicGpuPolicy';
import { GpuHealthTracker } from './GpuHealthTracker';
import { useInferenceTelemetryStore } from '../../state/useInferenceTelemetryStore';
import { selectPreferredBackend } from './BackendSelector';
import { DeviceCapabilityService } from './DeviceCapabilityService';
import { getRuntimeWorkloadLimits } from './RuntimeWorkloadPolicy';
import { ModelLifecycleManager } from './ModelLifecycleManager';

export interface InferenceErrorClassification {
  isBackendError: boolean;
  isCancellation: boolean;
  isNonRetryable: boolean;
}

/**
 * Classifies runtime inference errors so only genuine backend/GPU/allocation failures
 * trigger a single CPU fallback retry.
 */
export function classifyInferenceError(error: unknown): InferenceErrorClassification {
  const message = (error instanceof Error ? error.message : String(error || '')).toLowerCase();

  const isCancellation =
    /cancel|abort|stopped by user|interrupted/.test(message);

  const isNonRetryable =
    isCancellation ||
    /invalid (request|prompt|model|param)|malformed|timeout|timed out|disposed|not initialized|thermal/.test(
      message
    );

  const isBackendError =
    !isNonRetryable &&
    (/opencl|vulkan|metal|gpu|ggml|alloc|out of memory|oom|device|backend|cl_|vk_|llama_decode|native/.test(
      message
    ) ||
      message.length > 0);

  return {
    isBackendError,
    isCancellation,
    isNonRetryable,
  };
}

export interface CpuRetryCheckInput {
  error: unknown;
  activeBackend: HardwareAccelerationType;
  retriedOnCpu: boolean;
  emittedOutputLength: number;
  isAborted: boolean;
  thermalInterrupted: boolean;
}

export function shouldRetryOnCpu(input: CpuRetryCheckInput): boolean {
  if (input.isAborted || input.thermalInterrupted || input.retriedOnCpu) {
    return false;
  }
  if (input.activeBackend === 'CPU') {
    return false;
  }
  // Prevent duplicate streamed output if tokens were already committed to the UI/TTS.
  if (input.emittedOutputLength > 0) {
    return false;
  }
  const classification = classifyInferenceError(input.error);
  return classification.isBackendError && !classification.isNonRetryable;
}

export function validateGpuContextAcceptance(
  requestedGpuLayers: number,
  contextGpu: boolean | undefined,
  selectedDevices: string[] | undefined
): boolean {
  if (requestedGpuLayers <= 0) {
    return false;
  }
  const devices = selectedDevices || [];
  return (
    Boolean(contextGpu) ||
    devices.some((device) => /gpu|opencl|vulkan|metal|adreno|mali/i.test(device))
  );
}

/**
 * Strict context window scaling by hardware RAM tier (AUDIT-PERF-005):
 * <= 4 GB RAM or low memory: 1536 tokens
 * 6 GB RAM (4GB < RAM < 7.5GB): 2048 tokens
 * >= 8 GB RAM: 4096 tokens
 */
export function getRamContextCeiling(totalRamMb: number | null, isLowMemory: boolean): number {
  const effectiveRam = totalRamMb ?? (isLowMemory ? 3000 : 6000);
  return isLowMemory || effectiveRam <= 4096 ? 1536 : effectiveRam < 7500 ? 2048 : 4096;
}

export class NativeLlamaRuntime implements IModelRuntime {
  private ready = false;
  private initializing: Promise<boolean> | null = null;
  private context: LlamaContext | null = null;
  private loadedModelId: string | null = null;
  private loadedModelPath: string | null = null;
  private initializationTargetPath: string | null = null;
  private lastInitializationError: string | null = null;
  private modelAvailable = false;
  private activeBackend: HardwareAccelerationType = 'CPU';
  private activeBackendName = 'CPU Vector Engine (ARM NEON)';
  private activeThreads = 1;
  private isGenerating = false;
  private runtimeStatus: BackendRuntimeStatus = {
    requestedBackend: 'CPU',
    requestedGpuLayers: 0,
    actualGpuLayers: null,
    initializationSucceeded: false,
    inferenceVerified: false,
  };

  constructor() {
    DeviceEventEmitter.addListener('onMemoryPressure', async (pressure: string) => {
      if (pressure === 'CRITICAL' || pressure === 'high') {
        console.warn(
          '[NativeLlamaRuntime] Critical memory pressure received from OS. Gracefully releasing context to prevent OOM termination.'
        );
        if (this.isInferenceInProgress()) {
          try {
            await this.cancel();
          } catch (cancelErr) {
            console.warn(
              '[NativeLlamaRuntime] Could not cancel active inference during memory trim:',
              cancelErr
            );
          }
        }
        ModelLifecycleManager.getInstance().handleMemoryPressure(pressure);
        await this.unload();
      } else if (pressure === 'MODERATE') {
        ModelLifecycleManager.getInstance().handleMemoryPressure(pressure);
      }
    });
  }

  async initialize(modelPath?: string, forceBackend?: HardwareAccelerationType): Promise<boolean> {
    const activeModelId = await useModelStore.getState().hydrateActiveModel();
    let targetPath: string;
    try {
      targetPath = modelPath || (await this.resolveModelPath(activeModelId));
    } catch (error) {
      this.lastInitializationError = error instanceof Error ? error.message : String(error);
      this.modelAvailable = false;
      if (this.context) await this.unload();
      return false;
    }

    const userPref = useInferenceTelemetryStore.getState().userPreference;
    if (
      !forceBackend &&
      this.ready &&
      this.context &&
      this.loadedModelPath === targetPath &&
      (userPref === 'AUTO' || this.activeBackend === userPref)
    ) {
      return true;
    }
    if (this.initializing) {
      if (this.initializationTargetPath === targetPath && !forceBackend) {
        return this.initializing;
      }
      await this.initializing;
      if (!forceBackend && this.ready && this.context && this.loadedModelPath === targetPath) {
        return true;
      }
      return this.initialize(targetPath, forceBackend);
    }
    if (this.context) await this.unload();

    this.lastInitializationError = null;
    const settings = useSettingsStore.getState();
    const telemetryStore = useInferenceTelemetryStore.getState();
    this.initializationTargetPath = targetPath;

    this.initializing = (async () => {
      try {
        console.log('[NativeLlamaRuntime] Detecting hardware acceleration capabilities...');
        const hwInfo = await HardwareAccelerationDetector.detectCapabilities();
        const runtimeConditions = await DeviceCapabilityService.fetchRuntimeConditions();
        const initialLimits = getRuntimeWorkloadLimits(runtimeConditions, {
          threads: settings.cpuThreads,
          contextTokens: settings.contextLength,
          generationTokens: settings.config.maxTokens,
        });
        if (initialLimits.shouldStopInference || !initialLimits.allowNewInference) {
          throw new Error(
            `Model loading paused because the device thermal status is ${runtimeConditions.thermalStatus}. Let the device cool and try again.`
          );
        }

        const activeModelMeta = AvailableModels.find((item) => item.id === activeModelId);
        const primaryGpuDevice =
          hwInfo.detectedDevices.find(
            (d) => isLlamaGpuDevice(d) && d.deviceName === hwInfo.gpuDeviceName
          ) ||
          hwInfo.detectedDevices.find(isLlamaGpuDevice) ||
          null;

        // 1. Determine preferred backend: Forced Override -> User Override -> Benchmark Winner -> Hardware Detector
        const targetBackendType =
          forceBackend ??
          selectPreferredBackend({
            modelId: activeModelId,
            recommendedBackend: hwInfo.recommendedBackend,
            availableBackends: hwInfo.availableBackends,
            userPreference: telemetryStore.userPreference,
            benchmarkModelId: telemetryStore.benchmarkModelId,
            benchmarkWinner: telemetryStore.fastestBenchmarkedBackend,
          });

        console.log(
          `[NativeLlamaRuntime] Attempting initialization with target backend: ${targetBackendType}`
        );

        // 2. Hardware initialization hierarchy with automatic fallback:
        // GPU/NPU -> Android hardware acceleration -> CPU vector fallback
        const candidateBackends = this.buildFallbackChain(
          targetBackendType,
          hwInfo.availableBackends,
          activeModelId,
          hwInfo.gpuDeviceName || hwInfo.physicalGpuName || 'unknown',
          hwInfo.gpuBackendName || 'OpenCL'
        );

        let initializedContext: LlamaContext | null = null;
        let successfulBackend: HardwareBackendOption | null = null;
        let successfulThreads = 1;
        let successfulRequestedGpuLayers = 0;
        let lastInitError: string | null = null;

        for (const candidate of candidateBackends) {
          const config = candidate.config;
          const requestedThreads = Math.min(config.threads, settings.cpuThreads);
          const ramContextCeiling = getRamContextCeiling(hwInfo.totalRamMb, hwInfo.isLowMemory);
          const candidateLimits = getRuntimeWorkloadLimits(runtimeConditions, {
            threads: settings.batterySaverThrottling
              ? Math.max(1, requestedThreads - 1)
              : requestedThreads,
            contextTokens: Math.max(1024, Math.min(ramContextCeiling, settings.contextLength)),
            generationTokens: settings.config.maxTokens,
            gpuLayers: config.nGpuLayers ?? 0,
            batchSize: config.batchSize,
            uBatchSize: config.uBatchSize,
          });
          const effectiveThreads = candidateLimits.maxThreads;
          const contextLength = candidateLimits.maxContextTokens;

          const dynamicGpu =
            candidate.type === 'GPU'
              ? resolveDynamicGpuConfig({
                  modelId: activeModelId,
                  modelSizeBytes: activeModelMeta?.fileSizeBytes ?? null,
                  gpuDevice: primaryGpuDevice,
                  availableRamMb: hwInfo.availableRamMb,
                  contextLength,
                  workloadLimits: candidateLimits,
                  cacheTypeK: config.cacheTypeK,
                  cacheTypeV: config.cacheTypeV,
                })
              : null;

          const layerTiers = dynamicGpu
            ? dynamicGpu.candidateLayerTiers.filter((layers) => layers > 0)
            : [config.nGpuLayers ?? 0];
          const effectiveBatchSize = dynamicGpu ? dynamicGpu.batchSize : candidateLimits.maxBatchSize;
          const effectiveUBatchSize = dynamicGpu
            ? dynamicGpu.uBatchSize
            : candidateLimits.maxUBatchSize;
          const effectiveFlashAttn = dynamicGpu ? dynamicGpu.flashAttnType : undefined;

          if (candidate.type === 'GPU' && layerTiers.length === 0) {
            console.log(
              '[NativeLlamaRuntime] DynamicGpuPolicy selected 0 GPU layers for current memory/thermal budget; skipping GPU candidate.'
            );
            continue;
          }

          for (const requestedGpuLayers of layerTiers) {
            try {
              console.log(
                `[NativeLlamaRuntime] Trying candidate: ${candidate.name} (n_gpu_layers=${requestedGpuLayers}, batch=${effectiveBatchSize}/${effectiveUBatchSize})...`
              );

              const candidateContext = await initLlama({
                model: targetPath,
                n_ctx: contextLength,
                n_threads: effectiveThreads,
                n_gpu_layers: requestedGpuLayers,
                devices: candidate.config.devices,
                n_batch: effectiveBatchSize,
                n_ubatch: effectiveUBatchSize,
                flash_attn_type: effectiveFlashAttn,
                use_mmap: config.useMmap,
                use_mlock: false, // Prevent OOM crashes on mobile
                cache_type_k: config.cacheTypeK,
                cache_type_v: config.cacheTypeV,
              });

              const selectedDevices = candidateContext.devices || [];
              const npuSelected = selectedDevices.some((device) =>
                /hexagon|\bhtp\d*\b/i.test(device)
              );

              // Log device info for debugging
              console.log(`[NativeLlamaRuntime] Context initialized:`, {
                candidate: candidate.type,
                gpu: candidateContext.gpu,
                devices: selectedDevices,
                requestedGpuLayers,
                reasonNoGPU: candidateContext.reasonNoGPU,
              });

              const isGpuAcceptable =
                candidate.type === 'GPU' &&
                validateGpuContextAcceptance(
                  requestedGpuLayers,
                  candidateContext.gpu,
                  selectedDevices
                );
              const isNpuAcceptable = candidate.type === 'NPU' && npuSelected;
              const isCpuAcceptable = candidate.type === 'CPU';

              const backendActive = isGpuAcceptable || isNpuAcceptable || isCpuAcceptable;

              if (!backendActive && candidate.type !== 'CPU') {
                const reason =
                  candidate.type === 'GPU'
                    ? candidateContext.reasonNoGPU || 'The GPU backend could not be initialized.'
                    : 'The NPU backend could not be initialized.';
                await candidateContext.release();
                throw new Error(reason);
              }

              initializedContext = candidateContext;
              successfulBackend = candidate;
              successfulThreads = effectiveThreads;
              successfulRequestedGpuLayers = requestedGpuLayers;
              console.log(
                `[NativeLlamaRuntime] Initialized ${candidate.name}; accelerated devices: ${selectedDevices.join(', ') || 'CPU'}.`
              );
              break;
            } catch (initErr: unknown) {
              initializedContext = null;
              successfulBackend = null;
              lastInitError = initErr instanceof Error ? initErr.message : String(initErr);
              console.warn(
                `[NativeLlamaRuntime] ${candidate.name} (layers=${requestedGpuLayers}) unavailable (${lastInitError}), testing fallback...`
              );
            }
          }

          if (initializedContext && successfulBackend) {
            break;
          }

          if (candidate.type === 'GPU' && lastInitError) {
            GpuHealthTracker.recordFailure(
              hwInfo.gpuDeviceName || hwInfo.physicalGpuName || 'unknown',
              hwInfo.gpuBackendName || 'OpenCL',
              activeModelId,
              lastInitError
            );
          }
          if (lastInitError) {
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
        this.activeBackend =
          successfulBackend.type === 'GPU' && successfulRequestedGpuLayers <= 0
            ? 'CPU'
            : successfulBackend.type;
        this.activeBackendName = successfulBackend.name;
        this.activeThreads = successfulThreads;
        this.ready = true;
        this.modelAvailable = true;
        this.loadedModelId = activeModelId;
        this.loadedModelPath = targetPath;
        this.lastInitializationError = null;
        this.runtimeStatus = {
          requestedBackend: this.activeBackend,
          selectedDeviceName:
            initializedContext.devices?.[0] || hwInfo.gpuDeviceName || undefined,
          selectedBackend:
            this.activeBackend === 'GPU' ? hwInfo.gpuBackendName || 'GPU' : this.activeBackend,
          requestedGpuLayers: successfulRequestedGpuLayers,
          actualGpuLayers: null,
          initializationSucceeded: true,
          inferenceVerified: false,
        };
        ModelLifecycleManager.getInstance().registerLoadedModel(activeModelId, 'LLM', 1100);
        ModelLifecycleManager.getInstance().registerUnloadHook(activeModelId, async () => {
          await this.unload();
        });
        telemetryStore.setActiveBackend(this.activeBackend, this.activeBackendName);

        return true;
      } catch (e: unknown) {
        this.lastInitializationError = e instanceof Error ? e.message : String(e);
        console.warn(
          '[NativeLlamaRuntime] Model init failed completely:',
          this.lastInitializationError
        );
        this.ready = false;
        this.context = null;
        this.runtimeStatus = {
          requestedBackend: 'CPU',
          requestedGpuLayers: 0,
          actualGpuLayers: null,
          initializationSucceeded: false,
          inferenceVerified: false,
        };
        if (activeModelId) {
          ModelLifecycleManager.getInstance().unregisterUnloadHook(activeModelId);
          ModelLifecycleManager.getInstance().unloadModel(activeModelId);
        }
        this.loadedModelId = null;
        this.loadedModelPath = null;
        this.modelAvailable = false;
        return false;
      } finally {
        this.initializing = null;
        this.initializationTargetPath = null;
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
    availableBackends: HardwareBackendOption[],
    modelId = '',
    gpuDeviceName = 'unknown',
    gpuBackendName = 'OpenCL'
  ): HardwareBackendOption[] {
    const chain: HardwareBackendOption[] = [];
    const gpuDisabled =
      modelId.length > 0 &&
      GpuHealthTracker.isTemporarilyDisabled(gpuDeviceName, gpuBackendName, modelId);

    if (targetType === 'CPU') {
      const cpuOnly = availableBackends.find((b) => b.type === 'CPU');
      if (cpuOnly) chain.push(cpuOnly);
      return chain;
    }

    // Add target backend first (skipping GPU if circuit breaker tripped)
    const target = availableBackends.find((b) => b.type === targetType);
    if (target && !(target.type === 'GPU' && gpuDisabled)) {
      chain.push(target);
      console.log(
        `[NativeLlamaRuntime] Added target backend: ${target.type} (available: ${target.isAvailable})`
      );
    }

    // Try remaining non-CPU backends that are available and healthy
    for (const candidate of availableBackends
      .filter((backend) => backend.type !== 'CPU' && backend.isAvailable)
      .sort((left, right) => left.priority - right.priority)) {
      if (candidate.type === 'GPU' && gpuDisabled) continue;
      if (!chain.includes(candidate)) {
        chain.push(candidate);
        console.log(
          `[NativeLlamaRuntime] Added candidate: ${candidate.type} (available: ${candidate.isAvailable})`
        );
      }
    }

    // Always include CPU as final fallback
    const cpu = availableBackends.find((b) => b.type === 'CPU');
    if (cpu && !chain.includes(cpu)) {
      chain.push(cpu);
      console.log(`[NativeLlamaRuntime] Added CPU fallback`);
    }

    return chain;
  }

  private async resolveModelPath(modelId: string): Promise<string> {
    const model = AvailableModels.find((item) => item.id === modelId);
    if (!model) {
      throw new Error(`The selected local model "${modelId}" is not supported.`);
    }
    const resolvedPath = await new ModelDownloader().resolveInstalledModelPath(modelId);
    if (!resolvedPath) {
      throw new Error(
        `${model.name} is not installed or its model file is incomplete. Open Settings → AI model to download it again.`
      );
    }
    return resolvedPath;
  }

  isModelAvailable(): boolean {
    return this.modelAvailable;
  }

  async generate(prompt: string, options: ModelRuntimeOptions): Promise<string> {
    return this.generateInternal(prompt, options, false);
  }

  private async generateInternal(
    prompt: string,
    options: ModelRuntimeOptions,
    retriedOnCpu: boolean
  ): Promise<string> {
    if (options.signal?.aborted) throw new Error('Inference cancelled.');
    while (this.isGenerating || useInferenceTelemetryStore.getState().isBenchmarking) {
      if (options.signal?.aborted) throw new Error('Inference cancelled.');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const selectedModelId = await useModelStore.getState().hydrateActiveModel();
    if (!this.ready || !this.context || this.loadedModelId !== selectedModelId) {
      console.log('[NativeLlamaRuntime] Runtime not ready for the selected model, initializing...');
      const initialized = await this.initialize();
      if (!initialized || !this.context) {
        throw new Error(
          `Local AI model could not be loaded: ${this.lastInitializationError || 'initialization failed without a reported reason.'}`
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
    if (this.loadedModelId) {
      ModelLifecycleManager.getInstance().markModelUsed(this.loadedModelId);
    }

    const startTime = Date.now();
    let ttftMs = 0;
    let tokensGenerated = 0;
    let firstTokenSeen = false;
    let thermalInterrupted = false;
    let thermalPollInProgress = false;
    let thermalMonitor: ReturnType<typeof setInterval> | null = null;
    const responseStream = new ChatResponseStream();
    let emittedOutput = '';
    const abortCompletion = () => {
      if (!this.context) return;
      void this.context.stopCompletion().catch((error: unknown) => {
        console.warn('[NativeLlamaRuntime] Could not stop cancelled inference:', error);
      });
    };
    options.signal?.addEventListener('abort', abortCompletion, { once: true });

    try {
      const settings = useSettingsStore.getState();
      const runtimeConditions = await DeviceCapabilityService.fetchRuntimeConditions();
      const configuredTokens = options.maxTokens ?? settings.config.maxTokens;
      const workloadLimits = getRuntimeWorkloadLimits(runtimeConditions, {
        threads: this.activeThreads,
        contextTokens: settings.contextLength,
        generationTokens: configuredTokens,
      });
      if (workloadLimits.shouldStopInference) {
        throw new Error(
          `Inference stopped because the device thermal status is ${runtimeConditions.thermalStatus}. Let the device cool and try again.`
        );
      }

      thermalMonitor = setInterval(() => {
        if (thermalPollInProgress || thermalInterrupted) return;
        thermalPollInProgress = true;
        void DeviceCapabilityService.fetchRuntimeConditions()
          .then((conditions) => {
            const limits = getRuntimeWorkloadLimits(conditions, {
              threads: this.activeThreads,
              contextTokens: settings.contextLength,
              generationTokens: configuredTokens,
            });
            if (limits.shouldStopInference) {
              thermalInterrupted = true;
              console.warn(
                `[NativeLlamaRuntime] Stopping inference at thermal status ${conditions.thermalStatus}.`
              );
              return this.context?.stopCompletion().catch((error: unknown) => {
                console.warn(
                  '[NativeLlamaRuntime] Could not stop thermally interrupted inference:',
                  error
                );
              });
            }
          })
          .finally(() => {
            thermalPollInProgress = false;
          });
      }, 10_000);

      const reasoningMode = settings.config.reasoningMode ?? 'AUTO';
      const tierTokens =
        settings.hardwareTier === 'LOW' ? 192 : settings.hardwareTier === 'HIGH' ? 512 : 320;
      const maxTokens = Math.min(
        configuredTokens ?? tierTokens,
        workloadLimits.maxGenerationTokens
      );

      const completion = await this.context.completion(
        {
          prompt,
          n_predict: maxTokens,
          temperature: settings.batterySaverThrottling
            ? Math.min(options.temperature ?? settings.config.temperature, 0.4)
            : (options.temperature ?? settings.config.temperature),
          top_p: options.topP ?? settings.config.topP,
          stop: ['<|im_end|>', '<|im_start|>'],
          penalty_repeat: 1.1,
          penalty_last_n: 64,
          penalty_freq: 0.1,
          enable_thinking: reasoningMode !== 'OFF',
          reasoning_format: reasoningMode === 'OFF' ? 'none' : 'auto',
        },
        (data) => {
          if (options.signal?.aborted) return;
          if (!firstTokenSeen && data.token) {
            firstTokenSeen = true;
            ttftMs = Date.now() - startTime;
          }
          if (data.token) {
            tokensGenerated += 1;
          }
          if (options.onToken) {
            const fallbackChunk = responseStream.push(data.token || '');
            const output = cleanChatResponse(
              typeof data.content === 'string' ? data.content : `${emittedOutput}${fallbackChunk}`
            );
            if (output.startsWith(emittedOutput)) {
              const delta = output.slice(emittedOutput.length);
              if (delta) options.onToken(delta);
              emittedOutput = output;
            }
          }
        }
      );

      if (thermalInterrupted) {
        throw new Error(
          'Inference stopped because the device reached a critical thermal status. Let the device cool and try again.'
        );
      }

      const totalDuration = Date.now() - startTime;
      const text = cleanChatResponse(completion.content || completion.text || '');
      if (options.onToken && text.startsWith(emittedOutput)) {
        const remainingOutput = text.slice(emittedOutput.length);
        if (remainingOutput) options.onToken(remainingOutput);
      }
      const tps =
        completion.timings?.predicted_per_second ||
        (tokensGenerated > 0 && totalDuration > 0 ? (tokensGenerated / totalDuration) * 1000 : 0);

      // Record performance telemetry & GPU health
      if (this.activeBackend === 'GPU') {
        this.runtimeStatus.inferenceVerified = true;
        GpuHealthTracker.recordSuccess(
          this.runtimeStatus.selectedDeviceName || 'unknown',
          this.runtimeStatus.selectedBackend || 'OpenCL',
          selectedModelId
        );
      }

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
    } catch (e: unknown) {
      if (thermalInterrupted) {
        await this.unload();
        throw new Error(
          'Inference stopped because the device reached a critical thermal status. Let the device cool and try again.'
        );
      }
      if (options.signal?.aborted) throw new Error('Inference cancelled.');
      const errorMsg = e instanceof Error ? e.message : String(e);
      console.warn(`[NativeLlamaRuntime] Inference error on ${this.activeBackend}:`, errorMsg);

      const canRetryOnCpu = shouldRetryOnCpu({
        error: e,
        activeBackend: this.activeBackend,
        retriedOnCpu,
        emittedOutputLength: emittedOutput.length,
        isAborted: Boolean(options.signal?.aborted),
        thermalInterrupted,
      });

      if (this.activeBackend === 'GPU') {
        GpuHealthTracker.recordFailure(
          this.runtimeStatus.selectedDeviceName || 'unknown',
          this.runtimeStatus.selectedBackend || 'OpenCL',
          selectedModelId,
          errorMsg || 'Runtime inference failure'
        );
      }

      if (canRetryOnCpu) {
        console.log('[NativeLlamaRuntime] Initiating single live fallback to CPU vector engine...');
        useInferenceTelemetryStore
          .getState()
          .recordFallback(this.activeBackend, 'CPU', errorMsg || 'Runtime inference failure');

        try {
          await this.unload();
          const cpuReady = await this.initialize(undefined, 'CPU');

          if (cpuReady && this.context) {
            console.log('[NativeLlamaRuntime] Retrying prompt once on CPU fallback...');
            this.isGenerating = false;
            return await this.generateInternal(prompt, options, true);
          }
        } catch (fallbackErr) {
          console.error('[NativeLlamaRuntime] CPU fallback recovery failed:', fallbackErr);
        }
      }

      throw new Error(`On-device inference failed: ${errorMsg}`);
    } finally {
      if (thermalMonitor) clearInterval(thermalMonitor);
      options.signal?.removeEventListener('abort', abortCompletion);
      this.isGenerating = false;
    }
  }

  async cancel(): Promise<void> {
    if (this.context) {
      try {
        await this.context.stopCompletion();
      } catch (error) {
        console.warn('[NativeLlamaRuntime] Could not stop inference:', error);
        throw error;
      }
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

  getLastError(): string | null {
    return this.lastInitializationError;
  }

  getActiveBackend(): HardwareAccelerationType {
    return this.activeBackend;
  }

  getRuntimeStatus(): BackendRuntimeStatus {
    return { ...this.runtimeStatus };
  }

  isInferenceInProgress(): boolean {
    return this.isGenerating || this.initializing !== null;
  }

  async unload(): Promise<void> {
    const modelId = this.loadedModelId;
    if (modelId) {
      ModelLifecycleManager.getInstance().unregisterUnloadHook(modelId);
      ModelLifecycleManager.getInstance().unloadModel(modelId);
    }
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
    this.loadedModelId = null;
    this.loadedModelPath = null;
  }
}
