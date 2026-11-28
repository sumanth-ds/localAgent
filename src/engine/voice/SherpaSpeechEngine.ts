import type { STTCallbacks, STTState } from '../../types/voice';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import { Logger } from '../diagnostics/Logger';
import { SpeechModelCatalog } from '../../speech/models/SpeechModelCatalog';
import { SpeechModelRepository } from '../../speech/models/SpeechModelRepository';
import { getModelDir } from '../../speech/models/SpeechModelStorage';

export interface SherpaConfig {
  sampleRate?: number;
  modelType?: 'transducer' | 'paraformer' | 'zipformer2_ctc' | 'auto';
  modelPath?: {
    type: 'asset' | 'file';
    path: string;
  };
}

interface SherpaStream {
  acceptWaveform?: (sampleRate: number, chunk: Float32Array) => Promise<void>;
  processAudioChunk?: (samples: number[] | Float32Array, sampleRate: number) => Promise<{ result?: { text?: string }; isEndpoint?: boolean }>;
  isReady: () => Promise<boolean>;
  decode: () => Promise<void>;
  getResult: () => Promise<{ text?: string }>;
  isEndpoint?: () => Promise<boolean>;
  reset: () => Promise<void>;
  inputFinished: () => Promise<void>;
  release: () => Promise<void>;
}

interface SherpaEngineContract {
  createStream: () => Promise<SherpaStream>;
  destroy?: () => Promise<void> | void;
}

/**
 * SherpaSpeechEngine:
 * 100% on-device, private streaming speech recognition using sherpa-onnx.
 * Runs on CPU / NPU with zero network calls and zero dependency on Google Speech Services.
 */
export class SherpaSpeechEngine {
  private static instance: SherpaSpeechEngine | null = null;
  private state: STTState = 'IDLE';
  private callbacks: STTCallbacks = {};
  private sherpaEngine: SherpaEngineContract | null = null;
  private activeStream: SherpaStream | null = null;
  private activeSessionId: string | null = null;
  private hasEmittedSpeechStart = false;
  private isInitialized = false;
  private config: SherpaConfig;

  private constructor() {
    this.config = {
      sampleRate: 16000,
      modelType: 'auto',
      modelPath: {
        type: 'asset',
        path: 'models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17',
      },
    };
  }

  static getInstance(): SherpaSpeechEngine {
    if (!this.instance) {
      this.instance = new SherpaSpeechEngine();
    }
    return this.instance;
  }

  setCallbacks(callbacks: STTCallbacks) {
    this.callbacks = { ...this.callbacks, ...callbacks };
  }

  getState(): STTState {
    return this.state;
  }

  private setState(state: STTState) {
    this.state = state;
    this.callbacks.onStateChange?.(state);
  }

  /**
   * Check if react-native-sherpa-onnx native module and STT model are ready
   */
  async isAvailable(): Promise<boolean> {
    if (this.isInitialized && this.sherpaEngine) return true;
    return false;
  }

  /**
   * Resolves an installed Sherpa-ONNX model from SpeechModelRepository + SpeechModelStorage
   * and initializes the streaming engine if not already initialized.
   */
  async ensureInitialized(language?: string): Promise<boolean> {
    if (this.isInitialized && this.sherpaEngine) return true;

    try {
      const repo = new SpeechModelRepository();
      await repo.hydrate();
      const installedIds = repo.getInstalledModels();
      if (installedIds.length === 0) {
        return false;
      }

      const catalog = new SpeechModelCatalog();
      const manifests = installedIds
        .map((id) => catalog.getById(id))
        .filter((m): m is NonNullable<typeof m> => Boolean(m));

      const normalizedLang = language?.toLowerCase();
      const preferred =
        (normalizedLang
          ? manifests.find((m) =>
              m.languages.some((l) => l.toLowerCase() === normalizedLang)
            )
          : undefined) ??
        manifests[0];

      const modelId = preferred?.id ?? installedIds[0];
      const version = preferred?.version ?? '1.0.0';
      const modelDir = getModelDir(modelId, version);
      return await this.init({
        modelPath: { type: 'file', path: modelDir },
        modelType: 'auto',
      });
    } catch (err: unknown) {
      Logger.debug('SherpaSpeechEngine', 'ensureInitialized failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  }

  /**
   * Initializes the Sherpa-ONNX streaming STT engine.
   */
  async init(customConfig?: Partial<SherpaConfig>): Promise<boolean> {
    if (this.isInitialized && this.sherpaEngine) return true;

    if (customConfig) {
      this.config = { ...this.config, ...customConfig };
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { createStreamingSTT } = require('react-native-sherpa-onnx/stt');
      if (typeof createStreamingSTT !== 'function') {
        return false;
      }

      this.sherpaEngine = await createStreamingSTT({
        modelPath: this.config.modelPath,
        modelType: this.config.modelType ?? 'auto',
        enableEndpoint: true,
        endpointConfig: {
          rule1: {
            mustContainNonSilence: false,
            minTrailingSilence: 2.4,
            minUtteranceLength: 0.0,
          },
          rule2: {
            mustContainNonSilence: true,
            minTrailingSilence: 1.2,
            minUtteranceLength: 0.0,
          },
          rule3: {
            mustContainNonSilence: false,
            minTrailingSilence: 0.0,
            minUtteranceLength: 20.0,
          },
        },
      });

      this.isInitialized = true;
      return true;
    } catch (err: unknown) {
      console.warn('[SherpaSpeechEngine] Init error:', err instanceof Error ? err.message : String(err));
      return false;
    }
  }

  /**
   * Start a streaming recognition session.
   */
  async startListening(listeningSessionId?: string): Promise<boolean> {
    if (this.state !== 'IDLE') {
      await this.stopListening(false);
    }

    this.activeSessionId = listeningSessionId ?? null;
    this.hasEmittedSpeechStart = false;
    this.setState('STARTING');

    if (!this.sherpaEngine) {
      const ok = await this.init();
      if (!ok) {
        this.activeSessionId = null;
        this.setState('ERROR');
        this.callbacks.onError?.('Sherpa-ONNX model not initialized', listeningSessionId);
        return false;
      }
    }

    try {
      if (!this.sherpaEngine) return false;
      this.activeStream = await this.sherpaEngine.createStream();
      this.setState('LISTENING');
      return true;
    } catch (err: unknown) {
      this.activeSessionId = null;
      this.setState('ERROR');
      this.callbacks.onError?.(
        err instanceof Error ? err.message : 'Could not create Sherpa STT stream',
        listeningSessionId
      );
      return false;
    }
  }

  /**
   * Process a chunk of PCM audio samples (Float32 in [-1, 1]).
   * Emits onPartialResult in real-time, and onFinalResult when endpoint silence is detected.
   */
  async processAudioChunk(
    samples: number[] | Float32Array,
    listeningSessionId?: string
  ): Promise<void> {
    if (!this.activeStream || this.state === 'IDLE') return;
    if (listeningSessionId && this.activeSessionId && listeningSessionId !== this.activeSessionId) {
      return;
    }

    const sessionId = this.activeSessionId ?? listeningSessionId;

    try {
      const res = await this.activeStream.processAudioChunk?.(
        samples,
        this.config.sampleRate ?? 16000
      );
      const result = res?.result;
      const isEndpoint = res?.isEndpoint;

      if (result?.text) {
        if (!this.hasEmittedSpeechStart) {
          this.hasEmittedSpeechStart = true;
          this.setState('RECORDING');
          this.callbacks.onSpeechStarted?.(sessionId);
        }
        this.callbacks.onPartialResult?.(result.text, sessionId);
      }

      if (isEndpoint) {
        this.setState('PROCESSING');
        this.callbacks.onSpeechEnded?.(sessionId);

        const finalText = result?.text || '';
        const streamToRelease = this.activeStream;
        this.activeStream = null;
        this.activeSessionId = null;
        this.hasEmittedSpeechStart = false;
        this.setState('IDLE');
        useAudioVisualizerStore.getState().setAudioMetrics(0.05);
        this.callbacks.onFinalResult?.(finalText, sessionId);

        if (streamToRelease) {
          await streamToRelease.release().catch(() => undefined);
        }
      }
    } catch (err: unknown) {
      console.warn('[SherpaSpeechEngine] Process audio chunk error:', err);
    }
  }

  /**
   * Stop listening and optionally finalize any remaining speech.
   */
  async stopListening(emitFinal = true): Promise<boolean> {
    const sessionId = this.activeSessionId ?? undefined;
    this.activeSessionId = null;
    this.hasEmittedSpeechStart = false;
    if (this.state === 'IDLE' && !this.activeStream) return true;

    try {
      if (this.activeStream) {
        if (emitFinal) {
          await this.activeStream.inputFinished();
          if (await this.activeStream.isReady()) {
            await this.activeStream.decode();
            const result = await this.activeStream.getResult();
            if (result?.text) {
              this.callbacks.onFinalResult?.(result.text, sessionId);
            }
          }
        }
        await this.activeStream.release();
        this.activeStream = null;
      }
    } catch (err: unknown) {
      console.warn('[SherpaSpeechEngine] Stop listening error:', err);
    } finally {
      this.setState('IDLE');
      useAudioVisualizerStore.getState().setAudioMetrics(0.05);
    }

    return true;
  }

  /**
   * Release native resources.
   */
  async destroy(): Promise<void> {
    await this.stopListening();
    if (this.sherpaEngine) {
      try {
        await this.sherpaEngine.destroy?.();
      } catch (e) {
        Logger.warn('SherpaSpeechEngine', 'Error destroying sherpa engine', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
      this.sherpaEngine = null;
      this.isInitialized = false;
    }
  }
}
