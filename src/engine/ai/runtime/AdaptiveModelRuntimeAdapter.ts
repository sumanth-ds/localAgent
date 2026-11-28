import * as FileSystem from 'expo-file-system/legacy';
import type { ModelRuntimeOptions } from '../../../types/model';
import { ChatResponseStream, cleanChatResponse } from '../ChatResponse';
import type { IModelRuntime } from '../IModelRuntime';
import { LITERT_MODEL_CATALOG } from '../models/LitertModelCatalog';
import { LitertModelManager } from '../models/LitertModelManager';
import { InferenceService } from './InferenceService';
import { LiteRtLmRuntime } from './LiteRtLmRuntime';

/**
 * Adapts the unified [InferenceService] + [LiteRtLmRuntime] to the existing [IModelRuntime]
 * contract used by AIOrchestrator, VoiceSessionController, and LocalActionReasoner.
 */
export class AdaptiveModelRuntimeAdapter implements IModelRuntime {
  private readonly runtime: LiteRtLmRuntime;
  private readonly modelManager: LitertModelManager;
  private readonly service: InferenceService;
  private lastError: string | null = null;
  private activeRequestId: string | null = null;

  constructor(
    filesDir = FileSystem.documentDirectory ?? '/data/user/0/com.localagent/files',
    cacheDir = FileSystem.cacheDirectory ?? '/data/user/0/com.localagent/cache'
  ) {
    this.runtime = new LiteRtLmRuntime();
    this.modelManager = new LitertModelManager(filesDir, cacheDir);
    this.service = new InferenceService(this.runtime, this.modelManager);
  }

  async initialize(modelPath?: string): Promise<boolean> {
    const model = LITERT_MODEL_CATALOG[0];
    const resolvedPath =
      modelPath ?? this.modelManager.getStoragePaths(model).modelFilePath;

    if (resolvedPath.toLowerCase().endsWith('.gguf')) {
      this.lastError =
        'GGUF models are not supported by LiteRT-LM. Please download Qwen 3 · 0.6B (LiteRT-LM).';
      return false;
    }

    const result = await this.service.prepareModel(model, resolvedPath);
    this.lastError = result.success ? null : result.error ?? 'Initialization failed';
    return result.success;
  }

  async generate(prompt: string, options: ModelRuntimeOptions): Promise<string> {
    const requestId = `litert-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.activeRequestId = requestId;
    const streamFilter = new ChatResponseStream();
    let finalText = '';

    try {
      for await (const event of this.service.generate({
        requestId,
        prompt,
        maxTokens: options.maxTokens,
        temperature: options.temperature,
        topP: options.topP,
        signal: options.signal,
      })) {
        if (event.type === 'token') {
          const filtered = streamFilter.push(event.text);
          if (filtered && options.onToken) {
            options.onToken(filtered);
          }
        } else if (event.type === 'completed') {
          finalText = cleanChatResponse(event.fullText);
        } else if (event.type === 'error') {
          this.lastError = event.error;
          throw new Error(event.error);
        }
      }

      const trailing = streamFilter.finish();
      if (trailing && options.onToken) {
        options.onToken(trailing);
      }

      return finalText;
    } finally {
      if (this.activeRequestId === requestId) {
        this.activeRequestId = null;
      }
    }
  }

  async cancel(): Promise<void> {
    await this.runtime.cancel(this.activeRequestId ?? undefined);
  }

  isReady(): boolean {
    return this.runtime.isReady();
  }

  getRuntimeName(): string {
    const status = this.service.getStatus();
    return `LiteRT-LM (${status.activeBackend ?? 'CPU'})`;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  async unload(): Promise<void> {
    await this.service.unloadIfIdle();
  }
}
