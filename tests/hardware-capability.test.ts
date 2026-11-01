import assert from 'node:assert/strict';
import test from 'node:test';
import { getRecommendedModelForDevice, isModelSupportedByDevice, AvailableModels } from '../src/constants/ModelCatalog';
import { detectCpuVectorExtensions } from '../src/engine/ai/CpuFeatureDetector';
import { getGpuAvailabilityStatus } from '../src/engine/ai/GpuAvailabilityStatus';
import { selectPreferredBackend } from '../src/engine/ai/BackendSelector';
import type { HardwareBackendOption } from '../src/engine/ai/HardwareAccelerationDetector';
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
