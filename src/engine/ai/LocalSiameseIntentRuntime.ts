import {
  INTENT_TAXONOMY,
  INTENT_TAXONOMY_BY_ID,
  type CanonicalIntentId,
  type IntentTaxonomyEntry,
} from '../agent/IntentTaxonomy';
import type {
  IIntentClassifierRuntime,
  IntentClassifierHealth,
  IntentClassifierOptions,
  IntentPrediction,
} from './IIntentClassifierRuntime';

const VECTOR_DIM = 256;
const WORD_WEIGHT = 0.65;
const CHAR_WEIGHT = 0.35;

/**
 * FNV-1a 32-bit hash for deterministic, allocation-light feature hashing.
 */
function fnv1aHash(token: string, seed = 2166136261): number {
  let hash = seed >>> 0;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/^(?:hey\s+agent|ok\s+agent|hello\s+agent|agent|kyvanta)[,:\s]*/i, '')
    .replace(/[^a-z0-9\s']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function l2Normalize(vec: Float32Array): Float32Array {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  if (sumSq <= 1e-12) return vec;
  const invNorm = 1 / Math.sqrt(sumSq);
  for (let i = 0; i < vec.length; i++) {
    vec[i] *= invNorm;
  }
  return vec;
}

function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
  }
  return dot;
}

/**
 * Encodes an utterance into a fixed 256-d L2-normalized vector combining:
 * 1) Word unigram + bigram features (semantic/lexical signal)
 * 2) Character 3-gram + 4-gram features (ASR typo & morphology resilience)
 */
export function encodeSiameseFeatures(text: string): Float32Array {
  const vec = new Float32Array(VECTOR_DIM);
  const cleaned = normalizeText(text);
  if (!cleaned) return vec;

  const words = cleaned.split(' ').filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const h = fnv1aHash(`w:${w}`);
    const idx = h % VECTOR_DIM;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign * WORD_WEIGHT;

    if (i + 1 < words.length) {
      const bg = fnv1aHash(`bg:${w}_${words[i + 1]}`);
      const bgIdx = bg % VECTOR_DIM;
      const bgSign = (bg & 1) === 0 ? 1 : -1;
      vec[bgIdx] += bgSign * (WORD_WEIGHT * 0.85);
    }

    const padded = `^${w}$`;
    for (let j = 0; j <= padded.length - 3; j++) {
      const tri = padded.slice(j, j + 3);
      const ch = fnv1aHash(`c3:${tri}`);
      const chIdx = ch % VECTOR_DIM;
      const chSign = (ch & 1) === 0 ? 1 : -1;
      vec[chIdx] += chSign * CHAR_WEIGHT;
    }
  }

  return l2Normalize(vec);
}

interface PrototypeIndexEntry {
  intentId: CanonicalIntentId;
  vector: Float32Array;
}

/**
 * Lightweight, 100% offline Siamese prototype runtime inspired by LIDSNet's
 * word + character feature fusion. Used as the zero-dependency baseline and
 * fallback when a native ONNX/LiteRT LIDSNet binary is not loaded.
 */
export class LocalSiameseIntentRuntime implements IIntentClassifierRuntime {
  private readonly prototypes: PrototypeIndexEntry[] = [];
  private ready = false;

  constructor(taxonomy: readonly IntentTaxonomyEntry[] = INTENT_TAXONOMY) {
    for (const entry of taxonomy) {
      for (const phrase of entry.prototypes) {
        this.prototypes.push({
          intentId: entry.id,
          vector: encodeSiameseFeatures(phrase),
        });
      }
    }
    this.ready = this.prototypes.length > 0;
  }

  isReady(): boolean {
    return this.ready;
  }

  getHealth(): IntentClassifierHealth {
    return {
      ready: this.ready,
      backend: 'siamese-local-proto',
      parameterCount: this.prototypes.length * VECTOR_DIM,
      modelSizeBytes: this.prototypes.length * VECTOR_DIM * 4,
      vocabSize: VECTOR_DIM,
    };
  }

  /**
   * Adds a user-specific or few-shot prototype phrase at runtime (e.g. custom routine).
   */
  addPrototype(intentId: CanonicalIntentId, phrase: string): void {
    const vector = encodeSiameseFeatures(phrase);
    this.prototypes.push({ intentId, vector });
    this.ready = true;
  }

  async classify(
    utterance: string,
    options: IntentClassifierOptions = {}
  ): Promise<IntentPrediction | null> {
    if (!this.ready) return null;
    if (options.signal?.aborted) return null;

    const start = Date.now();
    const queryVec = encodeSiameseFeatures(utterance);
    if (queryVec.every((v) => v === 0)) {
      return null;
    }

    // Aggregate max cosine similarity per intent class
    const bestScoreByIntent = new Map<CanonicalIntentId, number>();
    for (const proto of this.prototypes) {
      if (options.signal?.aborted) return null;
      const sim = cosineSimilarity(queryVec, proto.vector);
      const prev = bestScoreByIntent.get(proto.intentId) ?? -1;
      if (sim > prev) {
        bestScoreByIntent.set(proto.intentId, sim);
      }
    }

    let topIntent: CanonicalIntentId | null = null;
    let topSim = -1;
    let secondIntent: CanonicalIntentId | null = null;
    let secondSim = -1;

    for (const [intentId, sim] of bestScoreByIntent.entries()) {
      if (sim > topSim) {
        secondIntent = topIntent;
        secondSim = topSim;
        topIntent = intentId;
        topSim = sim;
      } else if (sim > secondSim) {
        secondIntent = intentId;
        secondSim = sim;
      }
    }

    if (!topIntent) return null;
    const entry = INTENT_TAXONOMY_BY_ID.get(topIntent);
    if (!entry) return null;

    // Calibrate cosine similarity + margin into [0, 1] confidence
    const margin = Math.max(0, topSim - Math.max(0, secondSim));
    const confidence = Math.max(0, Math.min(1, topSim * 0.85 + margin * 0.5));
    const minConfidence = options.minConfidence ?? 0;
    if (confidence < minConfidence) {
      return null;
    }

    const latencyMs = Math.max(0, Date.now() - start);
    return {
      intentId: topIntent,
      domain: entry.domain,
      confidence,
      similarity: topSim,
      latencyMs,
      runnerUp: secondIntent
        ? {
            intentId: secondIntent,
            confidence: Math.max(0, Math.min(1, secondSim * 0.85)),
          }
        : undefined,
      backend: 'siamese-local-proto',
    };
  }
}
