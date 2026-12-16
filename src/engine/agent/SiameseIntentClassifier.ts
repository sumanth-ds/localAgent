import type {
  IIntentClassifierRuntime,
  IntentClassifierHealth,
  IntentClassifierOptions,
  IntentPrediction,
} from '../ai/IIntentClassifierRuntime';
import { LocalSiameseIntentRuntime } from '../ai/LocalSiameseIntentRuntime';
import {
  OnnxIntentClassifierRuntime,
  type LidsNetManifest,
  type OnnxIntentSessionRunner,
} from '../ai/OnnxIntentClassifierRuntime';
import { PromptSanitizer } from '../ai/PromptSanitizer';
import { INTENT_TAXONOMY_BY_ID, type IntentTaxonomyEntry } from './IntentTaxonomy';

export interface SiameseClassificationResult {
  prediction: IntentPrediction;
  entry: IntentTaxonomyEntry;
  /** True when confidence and margin meet the threshold for direct routing */
  isConfident: boolean;
}

const DEFAULT_ACCEPT_CONFIDENCE = 0.38;
const DEFAULT_MIN_MARGIN = 0.03;

/**
 * Orchestration-level service for LIDSNet-style semantic intent classification.
 * Runs 100% offline before heavy LLM skill reasoning to reduce TTFT and RAM pressure.
 */
export class SiameseIntentClassifier {
  private static instance: SiameseIntentClassifier | null = null;
  private runtime: IIntentClassifierRuntime;

  private constructor(runtime?: IIntentClassifierRuntime) {
    this.runtime = runtime ?? new LocalSiameseIntentRuntime();
  }

  static getInstance(): SiameseIntentClassifier {
    if (!this.instance) {
      this.instance = new SiameseIntentClassifier();
    }
    return this.instance;
  }

  /**
   * Allows swapping in a native ONNX/LiteRT LIDSNet runtime or a test double.
   */
  setRuntime(runtime: IIntentClassifierRuntime): void {
    this.runtime = runtime;
  }

  /**
   * Activates an ONNX/LiteRT LIDSNet runtime when a verified manifest and session runner
   * are available; falls back to LocalSiameseIntentRuntime if not ready.
   */
  configureOnnxRuntime(manifest: LidsNetManifest, runner: OnnxIntentSessionRunner | null): boolean {
    const onnxRuntime = new OnnxIntentClassifierRuntime(manifest, runner);
    if (onnxRuntime.isReady()) {
      this.runtime = onnxRuntime;
      return true;
    }
    this.runtime = new LocalSiameseIntentRuntime();
    return false;
  }

  getRuntime(): IIntentClassifierRuntime {
    return this.runtime;
  }

  getHealth(): IntentClassifierHealth {
    return this.runtime.getHealth();
  }

  async classify(
    rawUtterance: string,
    options: IntentClassifierOptions & { minMargin?: number } = {}
  ): Promise<SiameseClassificationResult | null> {
    if (options.signal?.aborted) return null;
    if (!this.runtime.isReady()) return null;

    const { sanitized } = PromptSanitizer.sanitizeUserInput(rawUtterance);
    const trimmed = sanitized.trim();
    if (!trimmed) return null;

    const prediction = await this.runtime.classify(trimmed, {
      signal: options.signal,
    });
    if (!prediction || options.signal?.aborted) return null;

    const entry = INTENT_TAXONOMY_BY_ID.get(prediction.intentId);
    if (!entry) return null;

    const minConfidence = options.minConfidence ?? DEFAULT_ACCEPT_CONFIDENCE;
    const minMargin = options.minMargin ?? DEFAULT_MIN_MARGIN;
    const margin = prediction.runnerUp
      ? prediction.confidence - prediction.runnerUp.confidence
      : prediction.confidence;

    const isConfident = prediction.confidence >= minConfidence && margin >= minMargin;

    return {
      prediction,
      entry,
      isConfident,
    };
  }
}
