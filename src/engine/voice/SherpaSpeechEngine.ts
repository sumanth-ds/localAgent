import type { STTCallbacks, STTState } from '../../types/voice';
import { useAudioVisualizerStore } from '../../state/useAudioVisualizerStore';
import { Logger } from '../diagnostics/Logger';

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
  async startListening(): Promise<boolean> {
    if (this.state !== 'IDLE') return true;

    this.setState('STARTING');

    if (!this.sherpaEngine) {
      const ok = await this.init();
      if (!ok) {
        this.setState('ERROR');
        this.callbacks.onError?.('Sherpa-ONNX model not initialized');
        return false;
      }
    }

    try {
      if (!this.sherpaEngine) return false;
      this.activeStream = await this.sherpaEngine.createStream();
      this.setState('LISTENING');
      return true;
    } catch (err: unknown) {
      this.setState('ERROR');
      this.callbacks.onError?.(err instanceof Error ? err.message : 'Could not create Sherpa STT stream');
      return false;
    }
  }

  /**
   * Process a chunk of PCM audio samples (Float32 in [-1, 1]).
   * Emits onPartialResult in real-time, and onFinalResult when endpoint silence is detected.
   */
  async processAudioChunk(samples: number[] | Float32Array): Promise<void> {
    if (!this.activeStream || this.state === 'IDLE') return;

    try {
      if (this.state === 'STARTING' || this.state === 'LISTENING') {
        this.setState('RECORDING');
        this.callbacks.onSpeechStarted?.();
      }

      const res = await this.activeStream.processAudioChunk?.(
        samples,
        this.config.sampleRate ?? 16000
      );
      const result = res?.result;
      const isEndpoint = res?.isEndpoint;

      if (result?.text) {
        this.callbacks.onPartialResult?.(result.text);
      }

      if (isEndpoint) {
        this.setState('PROCESSING');
        this.callbacks.onSpeechEnded?.();

        const finalText = result?.text || '';
        this.callbacks.onFinalResult?.(finalText);

        // Reset stream for next turn
        await this.activeStream.reset();
        this.setState('IDLE');
        useAudioVisualizerStore.getState().setAudioMetrics(0.05);
      }
    } catch (err: unknown) {
      console.warn('[SherpaSpeechEngine] Process audio chunk error:', err);
    }
  }

  /**
   * Stop listening and finalize any remaining speech.
   */
  async stopListening(): Promise<boolean> {
    if (this.state === 'IDLE') return true;

    try {
      if (this.activeStream) {
        await this.activeStream.inputFinished();
        if (await this.activeStream.isReady()) {
          await this.activeStream.decode();
          const result = await this.activeStream.getResult();
          if (result?.text) {
            this.callbacks.onFinalResult?.(result.text);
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
