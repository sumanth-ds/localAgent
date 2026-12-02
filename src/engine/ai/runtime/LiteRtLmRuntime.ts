import { EventEmitter } from 'expo-modules-core';
import ExpoLocalAi from '../../../../modules/expo-local-ai/src';
import type {
  BenchmarkResult,
  InferenceEvent,
  InferenceRequest,
  InferenceRuntime,
  RuntimeCapabilities,
  RuntimeConfig,
  RuntimeInitializationResult,
} from './InferenceRuntime';

export class LiteRtLmRuntime implements InferenceRuntime {
  private ready = false;
  private activeConfig: RuntimeConfig | null = null;
  private lastLoadTimeMs = 0;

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
    const startMs = Date.now();
    if (!ExpoLocalAi || !(ExpoLocalAi as unknown as Record<string, unknown>).initializeRuntimeAsync) {
      return {
        success: false,
        runtimeId: 'litert-lm',
        backend: config.backend,
        loadTimeMs: Date.now() - startMs,
        error: 'ExpoLocalAi native LiteRT-LM runtime is not linked in this build',
      };
    }

    try {
      const native = ExpoLocalAi as unknown as {
        initializeRuntimeAsync: (cfg: Record<string, unknown>) => Promise<{
          success: boolean;
          loadTimeMs?: number;
          error?: string;
        }>;
      };

      const res = await native.initializeRuntimeAsync({
        modelPath: config.modelPath,
        backend: config.backend,
        maxNumTokens: config.contextLength,
        cacheDir: config.cacheDir ?? null,
        systemPrompt: config.systemPrompt ?? null,
      });

      this.ready = res.success;
      this.activeConfig = res.success ? config : null;
      this.lastLoadTimeMs = res.loadTimeMs ?? Date.now() - startMs;

      return {
        success: res.success,
        runtimeId: 'litert-lm',
        backend: config.backend,
        loadTimeMs: this.lastLoadTimeMs,
        error: res.error,
      };
    } catch (error) {
      this.ready = false;
      return {
        success: false,
        runtimeId: 'litert-lm',
        backend: config.backend,
        loadTimeMs: Date.now() - startMs,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async *generate(request: InferenceRequest): AsyncIterable<InferenceEvent> {
    if (!this.ready || !ExpoLocalAi) {
      yield {
        type: 'error',
        requestId: request.requestId,
        error: 'LiteRT-LM runtime is not initialized',
      };
      return;
    }

    const native = ExpoLocalAi as unknown as {
      startGenerationAsync?: (req: Record<string, unknown>) => Promise<void>;
      cancelGenerationAsync?: (requestId?: string) => Promise<void>;
      addListener?: (name: string, cb: (payload: InferenceEvent) => void) => { remove: () => void };
    };

    if (typeof native.startGenerationAsync !== 'function') {
      yield {
        type: 'error',
        requestId: request.requestId,
        error: 'ExpoLocalAi native generation method is not linked in this build',
      };
      return;
    }

    const queue: InferenceEvent[] = [];
    let notify: (() => void) | null = null;
    let done = false;

    const pushEvent = (event: InferenceEvent) => {
      queue.push(event);
      if (
        event.type === 'completed' ||
        event.type === 'cancelled' ||
        event.type === 'error'
      ) {
        done = true;
      }
      if (notify) {
        const wake = notify;
        notify = null;
        wake();
      }
    };

    // In Expo SDK 52+, NativeModule extends EventEmitter directly; wrapping it in
    // `new EventEmitter(ExpoLocalAi)` detaches from native `sendEvent` callbacks.
    const emitter =
      typeof native.addListener === 'function'
        ? native
        : (new EventEmitter(ExpoLocalAi as never) as unknown as {
            addListener: (name: string, cb: (payload: InferenceEvent) => void) => { remove: () => void };
          });
    const sub = emitter.addListener!('onRuntimeEvent', (payload: InferenceEvent) => {
      if (payload?.requestId === request.requestId) {
        pushEvent(payload);
      }
    });

    const onAbort = () => {
      void this.cancel(request.requestId);
    };
    request.signal?.addEventListener('abort', onAbort, { once: true });

    try {
      await native.startGenerationAsync({
        requestId: request.requestId,
        prompt: request.prompt,
        systemPrompt: request.systemPrompt ?? null,
        maxTokens: request.maxTokens ?? 512,
      });

      while (!done || queue.length > 0) {
        if (queue.length > 0) {
          yield queue.shift()!;
        } else if (!done) {
          await new Promise<void>((resolve) => {
            notify = resolve;
          });
        }
      }
    } catch (error) {
      yield {
        type: 'error',
        requestId: request.requestId,
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      request.signal?.removeEventListener('abort', onAbort);
      sub.remove();
    }
  }

  async cancel(requestId?: string): Promise<void> {
    const native = ExpoLocalAi as unknown as {
      cancelGenerationAsync?: (id?: string) => Promise<void>;
    } | null;
    if (native?.cancelGenerationAsync) {
      await native.cancelGenerationAsync(requestId);
    }
  }

  async unload(): Promise<void> {
    const native = ExpoLocalAi as unknown as {
      unloadRuntimeAsync?: () => Promise<void>;
    } | null;
    if (native?.unloadRuntimeAsync) {
      await native.unloadRuntimeAsync();
    }
    this.ready = false;
    this.activeConfig = null;
  }

  async benchmark(): Promise<BenchmarkResult> {
    const config = this.activeConfig;
    if (!this.ready || !config) {
      return {
        runtimeId: 'litert-lm',
        backend: config?.backend ?? 'CPU',
        modelId: config?.modelId ?? 'unknown',
        loadTimeMs: this.lastLoadTimeMs,
        timeToFirstTokenMs: 0,
        prefillTokensPerSec: 0,
        decodeTokensPerSec: 0,
        passed: false,
        error: 'Runtime not initialized',
      };
    }

    const requestId = `bench-${Date.now()}`;
    const prompt = 'Reply with OK.';
    const startMs = Date.now();
    let ttftMs = 0;
    let decodeTps = 0;
    let totalTokens = 0;
    let passed = false;
    let error: string | undefined;

    for await (const event of this.generate({ requestId, prompt, maxTokens: 16 })) {
      if (event.type === 'token' && ttftMs === 0) {
        ttftMs = Date.now() - startMs;
      } else if (event.type === 'completed') {
        ttftMs = event.timeToFirstTokenMs || ttftMs;
        decodeTps = event.decodeTokensPerSec;
        totalTokens = event.totalTokens;
        passed = event.fullText.trim().length > 0;
      } else if (event.type === 'error') {
        error = event.error;
      }
    }

    const prefillTokensPerSec = ttftMs > 0 ? Math.round((4 / (ttftMs / 1000)) * 10) / 10 : 0;
    return {
      runtimeId: 'litert-lm',
      backend: config.backend,
      modelId: config.modelId,
      loadTimeMs: this.lastLoadTimeMs,
      timeToFirstTokenMs: ttftMs,
      prefillTokensPerSec,
      decodeTokensPerSec: decodeTps || totalTokens,
      passed,
      error,
    };
  }
}
