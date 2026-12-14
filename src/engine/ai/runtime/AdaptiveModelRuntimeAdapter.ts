import * as FileSystem from 'expo-file-system/legacy';
import type { ModelRuntimeOptions } from '../../../types/model';
import { useSettingsStore } from '../../../state/useSettingsStore';
import { useModelStore } from '../../../state/useModelStore';
import { useInferenceTelemetryStore } from '../../../state/useInferenceTelemetryStore';
import { ModelDownloader } from '../ModelDownloader';
import { ChatResponseStream, cleanChatResponse } from '../ChatResponse';
import type { IModelRuntime } from '../IModelRuntime';
import {
  findLitertModelByPath,
  LITERT_MODEL_CATALOG,
} from '../models/LitertModelCatalog';
import { LitertModelManager } from '../models/LitertModelManager';
import { InferenceService } from './InferenceService';
import { LiteRtLmRuntime } from './LiteRtLmRuntime';
import { getRuntimeWorkloadLimits } from '../RuntimeWorkloadPolicy';

export interface ParsedChatMlPrompt {
  systemPrompt?: string;
  userPrompt: string;
}

/**
 * Strips ChatML wrapper tokens (<|im_start|>...<|im_end|>) produced by PromptBuilder
 * because LiteRT-LM's Conversation API applies the model's native chat template itself.
 */
export function extractChatMlParts(rawPrompt: string): ParsedChatMlPrompt {
  if (!rawPrompt.includes('<|im_start|>')) {
    return { userPrompt: rawPrompt.trim() };
  }

  const systemMatch = rawPrompt.match(/<\|im_start\|>system\s*([\s\S]*?)<\|im_end\|>/i);
  const userMatches = Array.from(
    rawPrompt.matchAll(/<\|im_start\|>user\s*([\s\S]*?)(?:<\|im_end\|>|$)/gi)
  );
  const lastUser = userMatches.length > 0 ? userMatches[userMatches.length - 1][1].trim() : '';

  const fallbackCleaned = rawPrompt
    .replace(/<\|im_start\|>(?:system|user|assistant)\s*/gi, '')
    .replace(/<\|im_end\|>/gi, '')
    .trim();

  return {
    systemPrompt: systemMatch?.[1]?.trim() || undefined,
    userPrompt: lastUser || fallbackCleaned,
  };
}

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
    const matched = modelPath ? findLitertModelByPath(modelPath) : undefined;
    const model = matched ?? LITERT_MODEL_CATALOG[0];
    const resolvedPath =
      modelPath ?? this.modelManager.getStoragePaths(model).modelFilePath;

    if (resolvedPath.toLowerCase().endsWith('.gguf')) {
      this.lastError =
        'GGUF models are not supported by LiteRT-LM. Please download Qwen 3 · 0.6B (LiteRT-LM).';
      return false;
    }

    const userContextLength = useSettingsStore.getState().contextLength;
    const result = await this.service.prepareModel(model, resolvedPath, userContextLength);
    this.lastError = result.success ? null : result.error ?? 'Initialization failed';
    if (!result.success) {
      console.warn('[AdaptiveModelRuntimeAdapter] prepareModel failed:', this.lastError);
    }
    return result.success;
  }

  async generate(prompt: string, options: ModelRuntimeOptions): Promise<string> {
    if (!this.runtime.isReady()) {
      const activeModelId = await useModelStore.getState().hydrateActiveModel();
      const resolvedPath = await new ModelDownloader().resolveInstalledModelPath(activeModelId);
      const initialized = await this.initialize(resolvedPath ?? undefined);
      if (!initialized) {
        throw new Error(this.lastError || 'LiteRT-LM runtime could not be initialized.');
      }
    }

    const requestId = `litert-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.activeRequestId = requestId;
    const streamFilter = new ChatResponseStream();
    const { systemPrompt, userPrompt } = extractChatMlParts(prompt);
    console.info(
      `[AdaptiveModelRuntimeAdapter] generate req=${requestId} rawLen=${prompt.length} sysLen=${systemPrompt?.length ?? 0} userLen=${userPrompt.length}`
    );
    let finalText = '';
    const startedAt = Date.now();
    let ttftMs = 0;
    let decodeTps = 0;
    let totalTokens = 0;

    const profile = this.service.getStatus().deviceProfile;
    const workloadLimits = profile
      ? getRuntimeWorkloadLimits(
          {
            thermalStatus: profile.thermal.status,
            batteryPercent: profile.battery.levelPercent,
            isCharging: profile.battery.isCharging,
            isPowerSaveMode: profile.battery.isPowerSaveMode,
          },
          {
            threads: 4,
            contextTokens: useSettingsStore.getState().contextLength,
            generationTokens: options.maxTokens ?? 512,
          }
        )
      : null;

    if (workloadLimits && !workloadLimits.allowNewInference) {
      throw new Error(
        `Inference paused due to critical device thermal state (${profile?.thermal.status}).`
      );
    }

    const effectiveMaxTokens = workloadLimits
      ? Math.min(options.maxTokens ?? 512, workloadLimits.maxGenerationTokens)
      : options.maxTokens;

    try {
      for await (const event of this.service.generate({
        requestId,
        prompt: userPrompt,
        systemPrompt,
        maxTokens: effectiveMaxTokens,
        temperature: options.temperature,
        topP: options.topP,
        signal: options.signal,
      })) {
        if (event.type === 'token') {
          if (ttftMs === 0) {
            ttftMs = Date.now() - startedAt;
          }
          const filtered = streamFilter.push(event.text);
          if (filtered && options.onToken) {
            options.onToken(filtered);
          }
        } else if (event.type === 'completed') {
          finalText = cleanChatResponse(event.fullText);
          ttftMs = event.timeToFirstTokenMs > 0 ? event.timeToFirstTokenMs : ttftMs;
          decodeTps = event.decodeTokensPerSec;
          totalTokens = event.totalTokens;
        } else if (event.type === 'error') {
          this.lastError = event.error;
          throw new Error(event.error);
        }
      }

      const trailing = streamFilter.finish();
      if (trailing && options.onToken) {
        options.onToken(trailing);
      }

      const durationMs = Math.max(1, Date.now() - startedAt);
      const status = this.service.getStatus();
      const backend = status.activeBackend ?? 'CPU';
      const resolvedTps =
        decodeTps > 0 ? decodeTps : totalTokens > 0 ? (totalTokens * 1000) / durationMs : 0;
      useInferenceTelemetryStore
        .getState()
        .recordInferenceMetrics(
          backend,
          this.getRuntimeName(),
          ttftMs > 0 ? ttftMs : durationMs,
          resolvedTps,
          durationMs,
          totalTokens
        );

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
