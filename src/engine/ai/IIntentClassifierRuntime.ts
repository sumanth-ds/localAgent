import type { CanonicalIntentId, IntentDomain } from '../agent/IntentTaxonomy';

export interface IntentPrediction {
  intentId: CanonicalIntentId;
  domain: IntentDomain;
  /** Calibrated confidence in [0, 1] */
  confidence: number;
  /** Cosine similarity in [-1, 1] when using Siamese metric space */
  similarity: number;
  /** End-to-end classifier latency in milliseconds */
  latencyMs: number;
  /** Runner-up intent for ambiguity / margin checks */
  runnerUp?: {
    intentId: CanonicalIntentId;
    confidence: number;
  };
  /** Backend identifier for diagnostics (e.g. 'lidsnet-onnx' | 'siamese-local-proto') */
  backend: 'lidsnet-onnx' | 'siamese-local-proto';
}

export interface IntentClassifierOptions {
  signal?: AbortSignal;
  /** Optional minimum confidence threshold override */
  minConfidence?: number;
}

export interface IntentClassifierHealth {
  ready: boolean;
  backend: IntentPrediction['backend'];
  parameterCount?: number;
  modelSizeBytes?: number;
  vocabSize?: number;
}

/**
 * Runtime contract for on-device LIDSNet-style Siamese intent classification.
 * Implementations MUST run 100% offline with zero network egress.
 */
export interface IIntentClassifierRuntime {
  isReady(): boolean;
  getHealth(): IntentClassifierHealth;
  classify(utterance: string, options?: IntentClassifierOptions): Promise<IntentPrediction | null>;
}
