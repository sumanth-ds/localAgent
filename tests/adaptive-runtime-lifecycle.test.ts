import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { LitertModelManager } from '../src/engine/ai/models/LitertModelManager';
import { LITERT_MODEL_CATALOG } from '../src/engine/ai/models/LitertModelCatalog';
import { InferenceService } from '../src/engine/ai/runtime/InferenceService';
import { extractChatMlParts } from '../src/engine/ai/runtime/AdaptiveModelRuntimeAdapter';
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
});
