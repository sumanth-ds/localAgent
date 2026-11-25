import assert from 'node:assert/strict';
import test from 'node:test';
import { getRecommendedModelForDevice, isModelSupportedByDevice, AvailableModels } from '../src/constants/ModelCatalog';
import { detectCpuVectorExtensions } from '../src/engine/ai/CpuFeatureDetector';
import { getGpuAvailabilityStatus } from '../src/engine/ai/GpuAvailabilityStatus';
import { selectPreferredBackend } from '../src/engine/ai/BackendSelector';
import {
  evaluateGpuCapability,
  type HardwareBackendOption,
} from '../src/engine/ai/HardwareAccelerationDetector';
import { GpuHealthTracker } from '../src/engine/ai/GpuHealthTracker';
import {
  shouldRetryOnCpu,
  validateGpuContextAcceptance,
} from '../src/engine/ai/NativeLlamaRuntime';
import {
  clearDynamicGpuPolicyCache,
  resolveDynamicGpuConfig,
} from '../src/engine/ai/DynamicGpuPolicy';
import {
  buildBenchmarkCandidates,
  scoreBenchmarkRecord,
} from '../src/engine/ai/InferenceBenchmarkEngine';
import { ChatResponseStream, cleanChatResponse } from '../src/engine/ai/ChatResponse';
import { PromptBuilder } from '../src/engine/ai/PromptBuilder';
import { getRuntimeWorkloadLimits } from '../src/engine/ai/RuntimeWorkloadPolicy';

test('CPU vector extensions reflect reported features instead of assumed ARM features', () => {
  assert.deepEqual(
    detectCpuVectorExtensions(['asimd', 'fphp', 'asimddp']),
    ['ARM_NEON', 'FP16_VECTOR', 'ARM_DOTPROD']
  );
  assert.deepEqual(detectCpuVectorExtensions(['asimd', 'i8mm']), ['ARM_NEON', 'I8MM_MATRIX']);
  assert.deepEqual(detectCpuVectorExtensions([]), []);
});

test('model recommendation uses available memory and only prefers a detected GPU backend', () => {
  const cpuRecommendation = getRecommendedModelForDevice(7000, false, 2200);
  assert.equal(cpuRecommendation.model.id, 'smollm2-360m-instruct-q8_0');

  const gpuRecommendation = getRecommendedModelForDevice(7000, true, 2200);
  assert.equal(gpuRecommendation.model.id, 'qwen2.5-0.5b-instruct-q4_k_m');
});

test('model recommendation selects a small model when memory is constrained or unknown', () => {
  assert.equal(
    getRecommendedModelForDevice(2500, false, 1400).model.id,
    'smollm2-135m-instruct-q8_0'
  );

  const unknownMemory = getRecommendedModelForDevice(null, false, null);
  assert.equal(unknownMemory.model.id, 'smollm2-135m-instruct-q8_0');
  assert.match(unknownMemory.reason, /Memory is unavailable/);
});

test('workload policy scales down when the device is warm or on battery saver', () => {
  const requested = { threads: 6, contextTokens: 4096, generationTokens: 1024 };
  assert.deepEqual(
    getRuntimeWorkloadLimits(
      { thermalStatus: 'MODERATE', batteryPercent: 70, isCharging: false, isPowerSaveMode: false },
      requested
    ),
    {
      maxThreads: 5,
      maxContextTokens: 2048,
      maxGenerationTokens: 512,
      allowGpuOffload: true,
      maxGpuLayers: 16,
      maxBatchSize: 256,
      maxUBatchSize: 128,
      allowNewInference: true,
      preferEnergyEfficientProfile: false,
      shouldStopInference: false,
      shouldPauseBenchmark: true,
    }
  );
  const batterySaverLimits = getRuntimeWorkloadLimits(
    { thermalStatus: 'NORMAL', batteryPercent: 10, isCharging: false, isPowerSaveMode: true },
    requested
  );
  assert.equal(batterySaverLimits.maxThreads, 5);
  assert.equal(batterySaverLimits.maxGenerationTokens, 256);
  assert.equal(batterySaverLimits.shouldPauseBenchmark, true);
});

test('critical thermal states stop inference and pause benchmarks', () => {
  const limits = getRuntimeWorkloadLimits(
    { thermalStatus: 'CRITICAL', batteryPercent: 50, isCharging: false, isPowerSaveMode: false },
    { threads: 6, contextTokens: 4096, generationTokens: 1024 }
  );
  assert.equal(limits.maxThreads, 2);
  assert.equal(limits.maxContextTokens, 1536);
  assert.equal(limits.maxGenerationTokens, 256);
  assert.equal(limits.shouldStopInference, true);
  assert.equal(limits.shouldPauseBenchmark, true);
});

test('a physical GPU does not imply that an LLM GPU backend is available', () => {
  assert.deepEqual(getGpuAvailabilityStatus('Adreno 660', false), {
    label: 'GPU present · CPU fallback',
    description: 'Adreno 660 is detected on this device, but this app build has no GPU backend available for LLM inference. This model will run on CPU.',
  });

  test('backend selection ignores stale or unavailable model benchmark results', () => {
    const backends: HardwareBackendOption[] = [
      {
        type: 'CPU',
        name: 'CPU',
        description: '',
        isAvailable: true,
        priority: 3,
        config: { threads: 2, batchSize: 128, uBatchSize: 64, useMmap: true },
      },
      {
        type: 'GPU',
        name: 'GPU',
        description: '',
        isAvailable: false,
        priority: 1,
        config: { nGpuLayers: 99, threads: 2, batchSize: 128, uBatchSize: 64, useMmap: true },
      },
    ];
    const input = {
      modelId: 'model-a',
      recommendedBackend: 'CPU' as const,
      availableBackends: backends,
      userPreference: 'AUTO' as const,
      benchmarkModelId: 'model-b',
      benchmarkWinner: 'GPU' as const,
    };

    assert.equal(selectPreferredBackend(input), 'CPU');
    assert.equal(selectPreferredBackend({ ...input, benchmarkModelId: 'model-a' }), 'CPU');
    assert.equal(
      selectPreferredBackend({ ...input, userPreference: 'GPU' }),
      'GPU'
    );
  });
  assert.deepEqual(getGpuAvailabilityStatus(undefined, false), {
    label: 'GPU runtime unavailable',
    description: 'This app build has no GPU backend available for LLM inference. Physical GPU could not be identified; the model can still run on CPU.',
  });
  assert.deepEqual(getGpuAvailabilityStatus('Adreno 660', true), {
    label: 'GPU runtime available',
    description: 'The app LLM runtime can offload model layers to a GPU.',
  });
});

test('chat completion output stops at ChatML markers and strips an assistant prefix', () => {
  assert.equal(
    cleanChatResponse('assistant: A concise answer.<|im_end|>assistant: repeated text'),
    'A concise answer.'
  );
  assert.equal(cleanChatResponse('A plain answer without control tokens. '), 'A plain answer without control tokens.');
  assert.equal(
    cleanChatResponse('<think>private reasoning</think>The answer is 42.<|im_end|>'),
    'The answer is 42.'
  );
  assert.equal(cleanChatResponse('<think>unfinished private reasoning'), '');
});

test('reasoning mode requests private reasoning without exposing it in the prompt contract', () => {
  const prompt = PromptBuilder.buildPrompt('Solve this carefully.', [], '', [], 'ON');
  assert.match(prompt, /Reason carefully through difficult questions internally/);
  assert.match(prompt, /Never reveal private chain-of-thought/);
  assert.doesNotMatch(prompt, /Show your chain-of-thought/);
});

test('streamed reasoning markers split across tokens are withheld while the answer streams', () => {
  const stream = new ChatResponseStream();
  assert.equal(stream.push('<thi'), '');
  assert.equal(stream.push('nk>private thoughts'), '');
  assert.equal(stream.push('</thi'), '');
  assert.equal(stream.push('nk>The answer is 42.'), 'The answer is 42.');
  assert.equal(stream.finish(), '');
});


test('isModelSupportedByDevice filters out models that exceed RAM or lack GPU/NPU', () => {
  const dummyGpuModel = {
    id: 'test-gpu',
    name: 'Test GPU',
    minRamRequirementMb: 3000,
    preferredHardware: 'GPU',
  };
  const dummyNpuModel = {
    id: 'test-npu',
    name: 'Test NPU',
    minRamRequirementMb: 3000,
    preferredHardware: 'NPU',
  };
  const dummyCpuModel = {
    id: 'test-cpu',
    name: 'Test CPU',
    minRamRequirementMb: 3000,
    preferredHardware: 'CPU',
  };
  const dummyHeavyModel = {
    id: 'test-heavy',
    name: 'Test Heavy',
    minRamRequirementMb: 8000,
    preferredHardware: 'CPU',
  };

  // GPU not available -> GPU model should NOT show
  assert.equal(isModelSupportedByDevice(dummyGpuModel, 4096, false, false), false);
  // GPU available -> GPU model should show
  assert.equal(isModelSupportedByDevice(dummyGpuModel, 4096, true, false), true);

  // NPU not available -> NPU model should NOT show
  assert.equal(isModelSupportedByDevice(dummyNpuModel, 4096, false, false), false);
  // NPU available -> NPU model should show
  assert.equal(isModelSupportedByDevice(dummyNpuModel, 4096, false, true), true);

  // CPU model on 4GB device -> should show
  assert.equal(isModelSupportedByDevice(dummyCpuModel, 4096, false, false), true);

  // Heavy model requiring 8GB on 4GB device -> should NOT show
  assert.equal(isModelSupportedByDevice(dummyHeavyModel, 4096, false, false), false);
});

test('P0: evaluateGpuCapability separates physical GPU presence from verified llama.rn compute devices', () => {
  const physicalOnly = evaluateGpuCapability([], 'Adreno 750');
  assert.equal(physicalOnly.capabilityState, 'PHYSICAL_GPU_DETECTED');
  assert.equal(physicalOnly.isGpuAvailable, false);
  assert.equal(physicalOnly.selectedDevice, null);

  const verified = evaluateGpuCapability(
    [{ backend: 'OpenCL', type: 'gpu', deviceName: 'Adreno 750', maxMemorySize: 4_000_000_000 }],
    'Adreno 750'
  );
  assert.equal(verified.capabilityState, 'COMPUTE_BACKEND_FOUND');
  assert.equal(verified.isGpuAvailable, true);
  assert.equal(verified.selectedDevice?.deviceName, 'Adreno 750');

  const adreno660 = evaluateGpuCapability(
    [{ backend: 'OpenCL', type: 'gpu', deviceName: 'Adreno 660', maxMemorySize: 3_000_000_000 }],
    'Adreno 660'
  );
  assert.equal(adreno660.isGpuAvailable, false);
  assert.equal(adreno660.capabilityState, 'PHYSICAL_GPU_DETECTED');
});

test('P0: validateGpuContextAcceptance never accepts nGpuLayers=0 or missing GPU confirmation', () => {
  assert.equal(validateGpuContextAcceptance(0, true, ['Adreno 750']), false);
  assert.equal(validateGpuContextAcceptance(99, false, []), false);
  assert.equal(validateGpuContextAcceptance(99, true, []), true);
  assert.equal(validateGpuContextAcceptance(16, false, ['OpenCL:Adreno 750']), true);
});

test('P0: shouldRetryOnCpu enforces error classification, single retry, and no duplicate streamed output', () => {
  assert.equal(
    shouldRetryOnCpu({
      error: new Error('OpenCL clEnqueueNDRangeKernel failed'),
      activeBackend: 'GPU',
      retriedOnCpu: false,
      emittedOutputLength: 0,
      isAborted: false,
      thermalInterrupted: false,
    }),
    true
  );

  // Streamed output already emitted -> do not duplicate
  assert.equal(
    shouldRetryOnCpu({
      error: new Error('OpenCL device lost'),
      activeBackend: 'GPU',
      retriedOnCpu: false,
      emittedOutputLength: 12,
      isAborted: false,
      thermalInterrupted: false,
    }),
    false
  );

  // Cancelled or already retried or non-backend error -> do not retry
  assert.equal(
    shouldRetryOnCpu({
      error: new Error('OpenCL device lost'),
      activeBackend: 'GPU',
      retriedOnCpu: true,
      emittedOutputLength: 0,
      isAborted: false,
      thermalInterrupted: false,
    }),
    false
  );
  assert.equal(
    shouldRetryOnCpu({
      error: new Error('Inference cancelled.'),
      activeBackend: 'GPU',
      retriedOnCpu: false,
      emittedOutputLength: 0,
      isAborted: true,
      thermalInterrupted: false,
    }),
    false
  );
  assert.equal(
    shouldRetryOnCpu({
      error: new Error('Invalid prompt format'),
      activeBackend: 'GPU',
      retriedOnCpu: false,
      emittedOutputLength: 0,
      isAborted: false,
      thermalInterrupted: false,
    }),
    false
  );
});

test('P0: GpuHealthTracker trips circuit breaker on repeated failures and recovers after cooldown', () => {
  GpuHealthTracker.resetAll();
  const t0 = 1_000_000;
  const first = GpuHealthTracker.recordFailure('Adreno 750', 'OpenCL', 'qwen-0.5b', 'OOM', t0);
  assert.equal(first.temporarilyDisabled, false);

  const second = GpuHealthTracker.recordFailure('Adreno 750', 'OpenCL', 'qwen-0.5b', 'OOM', t0 + 1000);
  assert.equal(second.temporarilyDisabled, true);
  assert.equal(GpuHealthTracker.isTemporarilyDisabled('Adreno 750', 'OpenCL', 'qwen-0.5b', t0 + 2000), true);

  // After cooldown (5 min + 1s)
  assert.equal(
    GpuHealthTracker.isTemporarilyDisabled('Adreno 750', 'OpenCL', 'qwen-0.5b', t0 + 302_000),
    false
  );
});

test('P1: RuntimeWorkloadPolicy scales GPU/batch under thermal pressure without forcing CPU on low battery', () => {
  const lowBatteryLimits = getRuntimeWorkloadLimits(
    { thermalStatus: 'NORMAL', batteryPercent: 10, isCharging: false, isPowerSaveMode: false },
    { threads: 4, contextTokens: 4096, generationTokens: 512, gpuLayers: 99, batchSize: 512, uBatchSize: 256 }
  );
  assert.equal(lowBatteryLimits.allowGpuOffload, true);
  assert.equal(lowBatteryLimits.preferEnergyEfficientProfile, true);
  assert.equal(lowBatteryLimits.allowNewInference, true);
  assert.equal(lowBatteryLimits.maxBatchSize, 256);

  const severeLimits = getRuntimeWorkloadLimits(
    { thermalStatus: 'SEVERE', batteryPercent: 80, isCharging: false, isPowerSaveMode: false },
    { threads: 4, contextTokens: 4096, generationTokens: 512, gpuLayers: 99 }
  );
  assert.equal(severeLimits.allowNewInference, false);
  assert.equal(severeLimits.shouldPauseBenchmark, true);
});

test('P1: DynamicGpuPolicy uses conservative fallback when memory info is missing and recomputes on device/context change', () => {
  clearDynamicGpuPolicyCache();
  const normalLimits = getRuntimeWorkloadLimits(
    { thermalStatus: 'NORMAL', batteryPercent: 80, isCharging: false, isPowerSaveMode: false },
    { threads: 4, contextTokens: 4096, generationTokens: 512, gpuLayers: 99, batchSize: 512, uBatchSize: 256 }
  );

  const missingMem = resolveDynamicGpuConfig({
    modelId: 'qwen2.5-1.5b-instruct-q4_k_m',
    modelSizeBytes: null,
    gpuDevice: { backend: 'OpenCL', type: 'gpu', deviceName: 'Adreno 750', maxMemorySize: 0 },
    availableRamMb: null,
    contextLength: 2048,
    workloadLimits: normalLimits,
  });
  assert.equal(missingMem.isConservativeFallback, true);
  assert.ok(missingMem.nGpuLayers > 0 && missingMem.nGpuLayers < 99);
  assert.equal(missingMem.batchSize, 256);

  const fullFit = resolveDynamicGpuConfig({
    modelId: 'qwen2.5-0.5b-instruct-q4_k_m',
    modelSizeBytes: 491_400_032,
    gpuDevice: { backend: 'OpenCL', type: 'gpu', deviceName: 'Adreno 750', maxMemorySize: 4_000_000_000 },
    availableRamMb: 4000,
    contextLength: 2048,
    workloadLimits: normalLimits,
  });
  assert.equal(fullFit.isConservativeFallback, false);
  assert.equal(fullFit.nGpuLayers, 99);
  assert.equal(fullFit.cacheKey.deviceName, 'Adreno 750');

  const changedContext = resolveDynamicGpuConfig({
    modelId: 'qwen2.5-0.5b-instruct-q4_k_m',
    modelSizeBytes: 491_400_032,
    gpuDevice: { backend: 'OpenCL', type: 'gpu', deviceName: 'Adreno 740', maxMemorySize: 4_000_000_000 },
    availableRamMb: 4000,
    contextLength: 4096,
    workloadLimits: normalLimits,
  });
  assert.equal(changedContext.cacheKey.deviceName, 'Adreno 740');
  assert.equal(changedContext.cacheKey.contextLength, 4096);
});

test('P1: buildBenchmarkCandidates produces distinct GPU/CPU configs and allows CPU to win when faster', () => {
  const limits = getRuntimeWorkloadLimits(
    { thermalStatus: 'NORMAL', batteryPercent: 80, isCharging: false, isPowerSaveMode: false },
    { threads: 4, contextTokens: 1024, generationTokens: 12, gpuLayers: 99, batchSize: 512, uBatchSize: 256 }
  );
  const candidates = buildBenchmarkCandidates(
    {
      detectedDevices: [{ backend: 'OpenCL', type: 'gpu', deviceName: 'Adreno 750', maxMemorySize: 4_000_000_000 }],
      availableBackends: [
        {
          type: 'GPU',
          name: 'GPU Acceleration (Adreno 750)',
          description: '',
          isAvailable: true,
          priority: 1,
          config: { nGpuLayers: 99, devices: ['Adreno 750'], threads: 3, batchSize: 512, uBatchSize: 256, useMmap: true },
        },
        {
          type: 'CPU',
          name: 'CPU Vector Engine',
          description: '',
          isAvailable: true,
          priority: 3,
          config: { nGpuLayers: 0, threads: 4, batchSize: 512, uBatchSize: 256, useMmap: true },
        },
      ],
      recommendedBackend: 'GPU',
      gpuCapabilityState: 'COMPUTE_BACKEND_FOUND',
      deviceSocSummary: 'Snapdragon 8 Gen 3',
      cpuArchitecture: 'arm64-v8a',
      vectorExtensions: ['ARM_NEON'],
      totalRamMb: 8192,
      availableRamMb: 4096,
      isLowMemory: false,
      gpuDeviceName: 'Adreno 750',
    },
    'qwen2.5-0.5b-instruct-q4_k_m',
    491_400_032,
    'Q4_K_M',
    1024,
    limits
  );

  assert.ok(candidates.some((c) => c.key === 'GPU'));
  assert.ok(candidates.some((c) => c.key === 'GPU_PARTIAL'));
  assert.ok(candidates.some((c) => c.key === 'GPU_REDUCED_BATCH'));
  assert.ok(candidates.some((c) => c.key === 'CPU'));

  const cpuScore = scoreBenchmarkRecord({
    backend: 'CPU',
    name: 'CPU',
    isStable: true,
    tokensPerSecond: 32,
    timeToFirstTokenMs: 90,
    totalDurationMs: 400,
    tokensGenerated: 12,
    loadTimeMs: 250,
    timestamp: Date.now(),
  });
  const gpuScore = scoreBenchmarkRecord({
    backend: 'GPU',
    name: 'GPU',
    isStable: true,
    tokensPerSecond: 30,
    timeToFirstTokenMs: 220,
    totalDurationMs: 600,
    tokensGenerated: 12,
    loadTimeMs: 1400,
    timestamp: Date.now(),
  });
  assert.ok(cpuScore > gpuScore);
});
