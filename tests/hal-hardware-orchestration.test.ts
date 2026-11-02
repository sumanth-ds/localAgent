import test, { describe } from 'node:test';
import assert from 'node:assert/strict';

import { InferenceManager } from '../src/engine/ai/hal/InferenceManager';
import { QualcommNpuBackend } from '../src/engine/ai/hal/QualcommNpuBackend';
import { MediaTekNeuroPilotBackend } from '../src/engine/ai/hal/MediaTekNeuroPilotBackend';
import { GpuBackend } from '../src/engine/ai/hal/GpuBackend';
import { CpuBackend } from '../src/engine/ai/hal/CpuBackend';
import { ChipsetHardwareDetector } from '../src/engine/ai/hal/ChipsetHardwareDetector';
import { StartupBenchmarkManager } from '../src/engine/ai/hal/StartupBenchmarkManager';
import { ModelQuantizationCompatibility } from '../src/engine/ai/hal/ModelQuantizationCompatibility';
import { DynamicModuleLoader } from '../src/engine/ai/hal/DynamicModuleLoader';
import { VoiceAgentOrchestrator } from '../src/engine/agent/VoiceAgentOrchestrator';

describe('Local AI Assistant: Phase-wise Architecture & HAL Suite', () => {

  describe('Phase 1 & 3: Hardware Abstraction Layer & Backend Implementations', () => {
    test('Qualcomm Hexagon NPU backend executes with Q4_0 quantization', async () => {
      const npu = new QualcommNpuBackend(true);
      assert.equal(npu.isAvailable(), true);
      assert.equal(npu.type, 'NPU');
      assert.equal(npu.vendor, 'Qualcomm');

      const initialized = await npu.initialize();
      assert.equal(initialized, true);

      const loaded = await npu.loadModel('/models/qwen3-0.6b-q4_0.gguf', { quantization: 'Q4_0' });
      assert.equal(loaded, true);
      assert.equal(npu.isReady(), true);

      const tokens = await npu.generateTokens({ prompt: 'Hello NPU' });
      assert.ok(tokens.length > 0);

      const telemetry = npu.getTelemetry();
      assert.ok(telemetry.tokensPerSecond > 0);
      assert.ok(telemetry.timeToFirstTokenMs <= 20); // Hexagon low TTFT
    });

    test('MediaTek NeuroPilot backend supports APU/MDLA execution', async () => {
      const mtk = new MediaTekNeuroPilotBackend(true);
      assert.equal(mtk.isAvailable(), true);
      assert.equal(mtk.vendor, 'MediaTek');
      assert.equal(mtk.type, 'NPU');

      await mtk.initialize();
      await mtk.loadModel('/models/qwen-0.6b-int4.tflite');
      const tokens = await mtk.generateTokens({ prompt: 'Test NeuroPilot' });
      assert.ok(tokens.length > 0);

      const telemetry = mtk.getTelemetry();
      assert.ok(telemetry.tokensPerSecond > 0);
    });

    test('GPU backend handles OpenCL / Vulkan with latency tracking', async () => {
      const gpu = new GpuBackend('OpenCL', 'Qualcomm', true);
      assert.equal(gpu.type, 'GPU');
      assert.equal(gpu.gpuApi, 'OpenCL');

      await gpu.initialize();
      await gpu.loadModel('/models/qwen-0.6b.gguf');
      const output = await gpu.generateTokens({ prompt: 'Generate GPU' });
      assert.ok(output.length > 0);

      const telemetry = gpu.getTelemetry();
      assert.ok(telemetry.timeToFirstTokenMs >= 30); // Reflects GPU buffer init overhead
    });

    test('CPU backend is universal fallback with ARM NEON / QMX', async () => {
      const cpu = new CpuBackend(true);
      assert.equal(cpu.isAvailable(), true);
      assert.equal(cpu.type, 'CPU');

      await cpu.initialize();
      await cpu.loadModel('/models/qwen-0.6b.gguf');
      const output = await cpu.generateTokens({ prompt: 'Generate CPU' });
      assert.ok(output.length > 0);

      const telemetry = cpu.getTelemetry();
      assert.ok(telemetry.tokensPerSecond >= 20);
    });

    test('InferenceManager implements fallback hierarchy: NPU -> GPU -> CPU', async () => {
      const manager = InferenceManager.getInstance();

      // Configure backends: simulate NPU unavailable, GPU available
      const qcom = manager.getBackend('qualcomm-geniex-npu') as QualcommNpuBackend;
      const gpu = manager.getBackend('llama-cpp-gpu') as GpuBackend;
      if (qcom) qcom.setHardwareAvailable(false);
      if (gpu) gpu.setHardwareAvailable(true);

      const selected = await manager.selectOptimalBackend('/models/qwen.gguf');
      assert.equal(selected.type, 'GPU');

      // If GPU also unavailable, falls back to CPU
      if (gpu) gpu.setHardwareAvailable(false);
      const fallbackCpu = await manager.selectOptimalBackend('/models/qwen.gguf');
      assert.equal(fallbackCpu.type, 'CPU');
    });
  });

  describe('Phase 2: Hardware Detection & NNAPI Deprecation Compliance', () => {
    test('ChipsetHardwareDetector enforces NNAPI deprecation (Android 15 compliance)', async () => {
      const detection = await ChipsetHardwareDetector.scanDeviceHardware();
      assert.equal(detection.isNnapiDeprecated, true);
      assert.ok(detection.recommendedRuntime.length > 0);
    });
  });

  describe('Phase 4: Startup Benchmarking & Persistent Profile Caching', () => {
    test('Orchestrates startup benchmark, selects optimal backend and persists profile', async () => {
      const profile = await StartupBenchmarkManager.orchestrateStartupBackend(
        'qwen3-0.6b',
        '/models/qwen3-0.6b-q4_0.gguf',
        'Q4_0',
        true
      );

      assert.ok(profile.accelerator);
      assert.ok(profile.vendor);
      assert.ok(profile.runtime);
      assert.equal(profile.model, 'qwen3-0.6b');
      assert.equal(profile.quantization, 'Q4_0');

      // Subsequent call without forceRebenchmark uses cached profile
      const cached = await StartupBenchmarkManager.orchestrateStartupBackend(
        'qwen3-0.6b',
        '/models/qwen3-0.6b-q4_0.gguf',
        'Q4_0',
        false
      );

      assert.equal(cached.model, profile.model);
      assert.equal(cached.accelerator, profile.accelerator);
    });
  });

  describe('Phase 5: Model Quantization Compatibility Matrix', () => {
    test('Validates formula: MODEL + QUANTIZATION + OPERATOR SUPPORT + RUNTIME + CHIPSET', () => {
      // Hexagon NPU + Q4_0 = 100% kernel coverage
      const hexagonQ4 = ModelQuantizationCompatibility.evaluateCompatibility({
        modelId: 'qwen3-0.6b',
        quantization: 'Q4_0',
        accelerator: 'NPU',
        vendor: 'Qualcomm',
        runtime: 'GenieX',
      });
      assert.equal(hexagonQ4.isFullySupported, true);
      assert.equal(hexagonQ4.kernelCoveragePercent, 100);
      assert.equal(hexagonQ4.operatorFallbackRisk, 'NONE');

      // Hexagon NPU + Q8_0 = Warning: partial kernel coverage / CPU fallback penalty
      const hexagonQ8 = ModelQuantizationCompatibility.evaluateCompatibility({
        modelId: 'qwen3-0.6b',
        quantization: 'Q8_0',
        accelerator: 'NPU',
        vendor: 'Qualcomm',
        runtime: 'GenieX',
      });
      assert.equal(hexagonQ8.isFullySupported, false);
      assert.equal(hexagonQ8.operatorFallbackRisk, 'HIGH');

      // CPU = 100% operator coverage
      const cpuCheck = ModelQuantizationCompatibility.evaluateCompatibility({
        modelId: 'qwen3-0.6b',
        quantization: 'Q4_K_M',
        accelerator: 'CPU',
        vendor: 'ARM',
        runtime: 'llama.cpp CPU',
      });
      assert.equal(cpuCheck.isFullySupported, true);
      assert.equal(cpuCheck.operatorFallbackRisk, 'NONE');
    });
  });

  describe('Phase 6: Dynamic Modular Packaging & Size Optimization', () => {
    test('DynamicModuleLoader avoids monolithic APK bloat by determining on-demand module requirements', async () => {
      const status = await DynamicModuleLoader.evaluateDeviceModuleStatus();
      assert.ok(status.recommendedBackend);
      assert.ok(typeof status.downloadRequired === 'boolean');
      assert.ok(typeof status.estimatedDownloadSizeBytes === 'number');
    });
  });

  describe('Phase 7 & 8: Voice Agent Orchestrator & Deterministic Tool Execution', () => {
    test('Parses natural language WhatsApp command to strict structured JSON without UI micromanagement', async () => {
      const orchestrator = VoiceAgentOrchestrator.getInstance();

      const utterance = 'Open WhatsApp and message Rahul hello';
      const intent = await orchestrator.extractStructuredIntent(utterance);

      assert.equal(intent.intent, 'send_message');
      assert.equal(intent.app, 'whatsapp');
      assert.equal(intent.contact, 'Rahul');
      assert.equal(intent.message, 'hello');

      const toolResult = await orchestrator.executeDeterministicTool(intent, utterance);
      assert.equal(toolResult.success, true);
      assert.equal(toolResult.target, 'com.whatsapp');
      assert.ok(toolResult.message.includes('Rahul'));
    });

    test('Executes complete voice pipeline: Voice -> STT -> Small LLM -> Intent -> Tool -> Result -> TTS', async () => {
      const orchestrator = VoiceAgentOrchestrator.getInstance();
      const result = await orchestrator.processVoicePipeline('Open WhatsApp and message Rahul hello');

      assert.equal(result.utterance, 'Open WhatsApp and message Rahul hello');
      assert.equal(result.intent.intent, 'send_message');
      assert.equal(result.toolResult.success, true);
      assert.ok(result.synthesizedResponse.length > 0);
      assert.ok(result.executionDurationMs >= 0);
      assert.ok(result.acceleratorUsed.length > 0);
    });
  });
});
