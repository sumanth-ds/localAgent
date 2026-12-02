import type { STTCallbacks, STTState } from '../../types/voice';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import { useSpeechPreferencesStore } from '../../state/useSpeechPreferencesStore';
import { Logger } from '../diagnostics/Logger';
import { SpeechModelCatalog } from '../../speech/models/SpeechModelCatalog';
import { SpeechModelRepository } from '../../speech/models/SpeechModelRepository';
import { getModelDir } from '../../speech/models/SpeechModelStorage';

export interface SherpaConfig {
  sampleRate?: number;
  modelType?: 'transducer' | 'paraformer' | 'zipformer2_ctc' | 'nemo_ctc' | 'whisper' | 'auto';
  recognitionMode?: 'streaming' | 'offline';
  whisperLanguage?: string;
  whisperTask?: 'transcribe' | 'translate';
  modelId?: string;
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

interface SherpaOfflineEngineContract {
  transcribeSamples: (sampleRate: number, samples: number[]) => Promise<{ text?: string }>;
  destroy?: () => Promise<void> | void;
}

interface SherpaEngineContract {
  createStream: () => Promise<SherpaStream>;
  destroy?: () => Promise<void> | void;
}

/**
 * SherpaSpeechEngine:
 * 100% on-device, private streaming & offline speech recognition using sherpa-onnx.
 * Supports Zipformer2 streaming, AI4Bharat IndicConformer (NeMo CTC), and Whisper Small.
 */
export class SherpaSpeechEngine {
  private static instance: SherpaSpeechEngine | null = null;
  private state: STTState = 'IDLE';
  private callbacks: STTCallbacks = {};
  private sherpaEngine: SherpaEngineContract | null = null;
  private offlineEngine: SherpaOfflineEngineContract | null = null;
  private offlineSamplesBuffer: number[] = [];
  private activeModelId: string | null = null;
  private activeRecognitionMode: 'streaming' | 'offline' = 'streaming';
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
    if (this.isInitialized && (this.sherpaEngine || this.offlineEngine)) return true;
    return false;
  }

  /**
   * Resolves an installed Sherpa-ONNX model from SpeechModelRepository + SpeechModelStorage
   * and (re)initializes the engine whenever the selected model or language changes.
   */
  async ensureInitialized(language?: string): Promise<boolean> {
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

      const prefs = useSpeechPreferencesStore.getState().preferences;
      const selectedManifest = prefs.selectedModelId
        ? manifests.find((m) => m.id === prefs.selectedModelId)
        : undefined;

      const normalizedLang = (language || prefs.language)?.toLowerCase();
      const langManifest = normalizedLang
        ? manifests.find((m) =>
            m.languages.some((l) => l.toLowerCase() === normalizedLang)
          )
        : undefined;

      const preferred = selectedManifest ?? langManifest ?? manifests[0];
      const modelId = preferred?.id ?? installedIds[0];

      if (
        this.isInitialized &&
        (this.sherpaEngine || this.offlineEngine) &&
        this.activeModelId === modelId
      ) {
        return true;
      }

      if (this.isInitialized) {
        await this.destroy();
      }

      const version = preferred?.version ?? '1.0.0';
      const modelDir = getModelDir(modelId, version);
      const modelType: SherpaConfig['modelType'] =
        preferred?.architecture === 'whisper'
          ? 'whisper'
          : preferred?.architecture === 'nemo_ctc'
            ? 'nemo_ctc'
            : 'auto';

      return await this.init({
        modelId,
        modelPath: { type: 'file', path: modelDir },
        modelType,
        recognitionMode: preferred?.recognitionMode ?? 'streaming',
        whisperLanguage: normalizedLang?.split('-')[0] || undefined,
      });
    } catch (err: unknown) {
      Logger.debug('SherpaSpeechEngine', 'ensureInitialized failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  }

  /**
   * Initializes the Sherpa-ONNX streaming or offline STT engine.
   */
  async init(customConfig?: Partial<SherpaConfig>): Promise<boolean> {
    if (this.isInitialized && (this.sherpaEngine || this.offlineEngine)) return true;

    if (customConfig) {
      this.config = { ...this.config, ...customConfig };
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const sttMod = require('react-native-sherpa-onnx/stt');
      const mode = this.config.recognitionMode ?? 'streaming';
      this.activeRecognitionMode = mode;

      if (mode === 'offline' && typeof sttMod.createSTT === 'function') {
        const modelOptions =
          this.config.modelType === 'whisper'
            ? {
                whisper: {
                  language: this.config.whisperLanguage || '',
                  task: this.config.whisperTask || 'transcribe',
                },
              }
            : undefined;
        this.offlineEngine = await sttMod.createSTT({
          modelPath: this.config.modelPath,
          modelType: this.config.modelType ?? 'auto',
          preferInt8: true,
          modelOptions,
        });
        this.activeModelId = this.config.modelId ?? null;
        this.isInitialized = true;
        return true;
      }

      if (typeof sttMod.createStreamingSTT !== 'function') {
        return false;
      }

      this.sherpaEngine = await sttMod.createStreamingSTT({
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

      this.activeModelId = this.config.modelId ?? null;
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

    if (!this.sherpaEngine && !this.offlineEngine) {
      const ok = await this.init();
      if (!ok) {
        this.activeSessionId = null;
        this.setState('ERROR');
        this.callbacks.onError?.('Sherpa-ONNX model not initialized', listeningSessionId);
        return false;
      }
    }

    try {
      if (this.activeRecognitionMode === 'offline' && this.offlineEngine) {
        this.offlineSamplesBuffer = [];
        this.setState('LISTENING');
        return true;
      }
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
    if (this.state === 'IDLE') return;
    if (listeningSessionId && this.activeSessionId && listeningSessionId !== this.activeSessionId) {
      return;
    }

    const sessionId = this.activeSessionId ?? listeningSessionId;

    if (this.activeRecognitionMode === 'offline' && this.offlineEngine) {
      const arr = Array.isArray(samples) ? samples : Array.from(samples);
      for (let i = 0; i < arr.length; i += 1) {
        this.offlineSamplesBuffer.push(arr[i]);
      }
      if (!this.hasEmittedSpeechStart && arr.length > 0) {
        this.hasEmittedSpeechStart = true;
        this.setState('RECORDING');
        this.callbacks.onSpeechStarted?.(sessionId);
      }
      return;
    }

    if (!this.activeStream) return;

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
    if (this.state === 'IDLE' && !this.activeStream && this.offlineSamplesBuffer.length === 0) {
      return true;
    }

    try {
      if (this.activeRecognitionMode === 'offline' && this.offlineEngine) {
        const samples = this.offlineSamplesBuffer;
        this.offlineSamplesBuffer = [];
        if (emitFinal && samples.length > 0) {
          this.setState('PROCESSING');
          this.callbacks.onSpeechEnded?.(sessionId);
          const result = await this.offlineEngine.transcribeSamples(
            this.config.sampleRate ?? 16000,
            samples
          );
          if (result?.text) {
            this.callbacks.onFinalResult?.(result.text, sessionId);
          }
        }
      } else if (this.activeStream) {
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
    await this.stopListening(false);
    if (this.sherpaEngine) {
      try {
        await this.sherpaEngine.destroy?.();
      } catch (e) {
        Logger.warn('SherpaSpeechEngine', 'Error destroying sherpa engine', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
      this.sherpaEngine = null;
    }
    if (this.offlineEngine) {
      try {
        await this.offlineEngine.destroy?.();
      } catch (e) {
        Logger.warn('SherpaSpeechEngine', 'Error destroying offline sherpa engine', {
          error: e instanceof Error ? e.message : String(e),
        });
      }
      this.offlineEngine = null;
    }
    this.activeModelId = null;
    this.isInitialized = false;
  }
}
