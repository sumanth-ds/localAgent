import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { LitertModelManager } from '../src/engine/ai/models/LitertModelManager';
import { LITERT_MODEL_CATALOG } from '../src/engine/ai/models/LitertModelCatalog';
import { InferenceService } from '../src/engine/ai/runtime/InferenceService';
import { AdaptiveModelRuntimeAdapter, extractChatMlParts } from '../src/engine/ai/runtime/AdaptiveModelRuntimeAdapter';
import { useInferenceTelemetryStore } from '../src/state/useInferenceTelemetryStore';
import { useLLMHealthStore } from '../src/state/useLLMHealthStore';
import { AIOrchestrator } from '../src/engine/orchestrator/AIOrchestrator';
import type {
  BenchmarkResult,
  InferenceEvent,
  InferenceRequest,
  InferenceRuntime,
  RuntimeCapabilities,
  RuntimeConfig,
  RuntimeInitializationResult,
} from '../src/engine/ai/runtime/InferenceRuntime';

class MockInferenceRuntime implements InferenceRuntime {
  private ready = false;
  public initCalls: RuntimeConfig[] = [];
  public failBackends = new Set<string>();

  capabilities(): RuntimeCapabilities {
    return {
      runtimeId: 'litert-lm',
      supportedFormats: ['LITERTLM'],
      supportedBackends: ['CPU', 'GPU'],
      supportsStreaming: true,
      supportsCancellation: true,
    };
  }

  isReady(): boolean {
    return this.ready;
  }

  async initialize(config: RuntimeConfig): Promise<RuntimeInitializationResult> {
    this.initCalls.push(config);
    if (this.failBackends.has(config.backend)) {
      this.ready = false;
      return {
        success: false,
        runtimeId: 'litert-lm',
        backend: config.backend,
        loadTimeMs: 10,
        error: `${config.backend} init failed`,
      };
    }
    this.ready = true;
    return {
      success: true,
      runtimeId: 'litert-lm',
      backend: config.backend,
      loadTimeMs: 25,
    };
  }

  async *generate(request: InferenceRequest): AsyncIterable<InferenceEvent> {
    yield { type: 'token', requestId: request.requestId, text: 'Hello ' };
    yield {
      type: 'completed',
      requestId: request.requestId,
      fullText: 'Hello ',
      timeToFirstTokenMs: 40,
      decodeTokensPerSec: 20,
      totalTokens: 1,
    };
  }

  async cancel(): Promise<void> {}

  async unload(): Promise<void> {
    this.ready = false;
  }

  async benchmark(): Promise<BenchmarkResult> {
    return {
      runtimeId: 'litert-lm',
      backend: 'CPU',
      modelId: 'qwen3-0.6b-litertlm',
      loadTimeMs: 25,
      timeToFirstTokenMs: 40,
      prefillTokensPerSec: 30,
      decodeTokensPerSec: 20,
      passed: true,
    };
  }
}

describe('LitertModelManager & InferenceService Lifecycle', () => {
  test('enforces single-model ownership and refuses unload while RUNNING', async () => {
    const manager = new LitertModelManager('/data/files', '/data/cache');
    const paths = manager.getStoragePaths(LITERT_MODEL_CATALOG[0]);
    assert.equal(paths.modelFilePath, '/data/files/models/qwen3-0.6b-litertlm/Qwen3-0.6B_dynamic_wi4b32_afp32.litertlm');

    assert.equal(manager.beginLoad('qwen3-0.6b-litertlm'), true);
    manager.markReady('qwen3-0.6b-litertlm');
    assert.equal(manager.isModelLoaded('qwen3-0.6b-litertlm'), true);

    assert.equal(manager.beginInference(), true);
    assert.equal(manager.canUnload(), false);
    assert.equal(manager.beginUnload(), false);

    manager.endInference();
    assert.equal(manager.canUnload(), true);
    assert.equal(manager.beginUnload(), true);
    manager.completeUnload();
    assert.equal(manager.getState(), 'UNLOADED');
  });

  test('InferenceService falls back to CPU when GPU initialization fails', async () => {
    const runtime = new MockInferenceRuntime();
    runtime.failBackends.add('GPU');
    const manager = new LitertModelManager('/data/files', '/data/cache');
    const service = new InferenceService(runtime, manager);

    const init = await service.prepareModel(
      LITERT_MODEL_CATALOG[0],
      '/data/files/models/qwen3-0.6b-litertlm/Qwen3-0.6B.litertlm'
    );
    assert.equal(init.success, true);
    assert.equal(init.backend, 'CPU');

    const events: InferenceEvent[] = [];
    for await (const ev of service.generate({ requestId: 'r1', prompt: 'Hi' })) {
      events.push(ev);
    }
    assert.equal(events.length, 2);
    assert.equal(events[1].type, 'completed');
    assert.equal(await service.unloadIfIdle(), true);
  });

  test('extractChatMlParts strips ChatML tags so LiteRT-LM does not double-wrap prompts', () => {
    const raw = `<|im_start|>system\nYou are helpful.\n<|im_end|>\n<|im_start|>user\nExplain machine learning<|im_end|>\n<|im_start|>assistant\n`;
    const parsed = extractChatMlParts(raw);
    assert.equal(parsed.systemPrompt, 'You are helpful.');
    assert.equal(parsed.userPrompt, 'Explain machine learning');
  });

  test('InferenceService preserves underlying backend error when all backends fail', async () => {
    const runtime = new MockInferenceRuntime();
    runtime.failBackends.add('GPU');
    runtime.failBackends.add('CPU');
    const manager = new LitertModelManager('/data/files', '/data/cache');
    const service = new InferenceService(runtime, manager);

    const init = await service.prepareModel(
      LITERT_MODEL_CATALOG[0],
      '/data/files/models/qwen3-0.6b-litertlm/Qwen3-0.6B.litertlm'
    );
    assert.equal(init.success, false);
    assert.match(init.error ?? '', /CPU init failed/);
  });

  test('AdaptiveModelRuntimeAdapter records inference telemetry on completed generation', async () => {
    const adapter = new AdaptiveModelRuntimeAdapter('/data/files', '/data/cache');
    const runtime = Reflect.get(adapter, 'runtime') as InferenceRuntime;
    const service = Reflect.get(adapter, 'service') as InferenceService;

    const beforeCount = useInferenceTelemetryStore.getState().totalInferenceCount;
    const origIsReady = runtime.isReady.bind(runtime);
    const origGenerate = service.generate.bind(service);

    runtime.isReady = () => true;
    service.generate = async function* (req: InferenceRequest): AsyncIterable<InferenceEvent> {
      yield { type: 'token', requestId: req.requestId, text: 'Artificial intelligence ' };
      yield {
        type: 'completed',
        requestId: req.requestId,
        fullText: 'Artificial intelligence is software that learns patterns from data.',
        timeToFirstTokenMs: 42,
        decodeTokensPerSec: 28.5,
        totalTokens: 10,
      };
    };

    try {
      const output = await adapter.generate('What is AI?', {});
      assert.equal(output, 'Artificial intelligence is software that learns patterns from data.');
      const telemetry = useInferenceTelemetryStore.getState();
      assert.equal(telemetry.totalInferenceCount, beforeCount + 1);
      assert.equal(telemetry.lastTtftMs, 42);
      assert.equal(telemetry.lastTokensPerSecond, 28.5);
    } finally {
      runtime.isReady = origIsReady;
      service.generate = origGenerate;
    }
  });

  test('useLLMHealthStore defaults to LiteRT-LM model and records health check metrics', async () => {
    const initialState = useLLMHealthStore.getState();
    assert.equal(initialState.activeModelName, 'Qwen 3 · 0.6B (INT4 Fast)');

    const orchestrator = AIOrchestrator.getInstance();
    const origProcess = orchestrator.processUtterance.bind(orchestrator);

    orchestrator.processUtterance = async () => {
      useInferenceTelemetryStore
        .getState()
        .recordInferenceMetrics('CPU', 'LiteRT-LM (CPU)', 55, 24.2, 410, 12);
      return 'Artificial intelligence is the simulation of human intelligence by machines.';
    };

    try {
      const passed = await useLLMHealthStore.getState().runHealthCheck();
      assert.equal(passed, true);
      const state = useLLMHealthStore.getState();
      assert.equal(state.healthCheckPassed, true);
      assert.equal(state.modelStatus, 'Ready');
      assert.equal(state.healthCheckBackend, 'LiteRT-LM (CPU)');
      assert.equal(state.healthCheckTimeToFirstTokenMs, 55);
      assert.equal(state.healthCheckTokensPerSecond, 24.2);
    } finally {
      orchestrator.processUtterance = origProcess;
    }
  });

  test('InferenceService coalesces concurrent prepareModel calls instead of failing with LOADING', async () => {
    const runtime = new MockInferenceRuntime();
    const origInit = runtime.initialize.bind(runtime);
    runtime.initialize = async (cfg: RuntimeConfig) => {
      await new Promise((r) => setTimeout(r, 30));
      return origInit(cfg);
    };

    const manager = new LitertModelManager('/data/files', '/data/cache');
    const service = new InferenceService(runtime, manager);

    const [r1, r2] = await Promise.all([
      service.prepareModel(LITERT_MODEL_CATALOG[0], '/data/files/models/qwen3-0.6b-litertlm/Qwen3-0.6B.litertlm'),
      service.prepareModel(LITERT_MODEL_CATALOG[0], '/data/files/models/qwen3-0.6b-litertlm/Qwen3-0.6B.litertlm'),
    ]);

    assert.equal(r1.success, true);
    assert.equal(r2.success, true);
    assert.equal(runtime.initCalls.length, 1);
  });
});
