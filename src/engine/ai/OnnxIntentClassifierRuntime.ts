import { INTENT_TAXONOMY_BY_ID, type CanonicalIntentId } from '../agent/IntentTaxonomy';
import type {
  IIntentClassifierRuntime,
  IntentClassifierHealth,
  IntentClassifierOptions,
  IntentPrediction,
} from './IIntentClassifierRuntime';

export interface LidsNetManifest {
  modelFile: string;
  sha256: string;
  parameterCount: number;
  sizeBytes: number;
  maxWords: number;
  maxCharsPerWord: number;
  labels: CanonicalIntentId[];
  wordVocab: Record<string, number>;
  charVocab: Record<string, number>;
}

export interface OnnxIntentSessionRunner {
  /**
   * Executes inference on a preloaded ONNX/LiteRT session and returns raw class logits.
   */
  runLogits(
    wordIds: Int32Array,
    charIds: Int32Array,
    maxWords: number,
    maxCharsPerWord: number,
    signal?: AbortSignal
  ): Promise<Float32Array | number[]>;
}

function normalizeUtterance(text: string): string {
  return text
    .toLowerCase()
    .replace(/^(?:hey\s+agent|ok\s+agent|hello\s+agent|agent|kyvanta)[,:\s]*/i, '')
    .replace(/[^a-z0-9\s']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeForLidsNet(
  utterance: string,
  manifest: Pick<LidsNetManifest, 'maxWords' | 'maxCharsPerWord' | 'wordVocab' | 'charVocab'>
): { wordIds: Int32Array; charIds: Int32Array } {
  const { maxWords, maxCharsPerWord, wordVocab, charVocab } = manifest;
  const wordIds = new Int32Array(maxWords);
  const charIds = new Int32Array(maxWords * maxCharsPerWord);

  const cleaned = normalizeUtterance(utterance);
  if (!cleaned) {
    return { wordIds, charIds };
  }

  const unkWord = wordVocab['<unk>'] ?? 1;
  const unkChar = charVocab['<unk>'] ?? 1;
  const words = cleaned.split(' ').filter(Boolean).slice(0, maxWords);

  for (let wIdx = 0; wIdx < words.length; wIdx++) {
    const word = words[wIdx];
    wordIds[wIdx] = wordVocab[word] ?? unkWord;

    const charLimit = Math.min(word.length, maxCharsPerWord);
    const rowOffset = wIdx * maxCharsPerWord;
    for (let cIdx = 0; cIdx < charLimit; cIdx++) {
      const ch = word[cIdx];
      charIds[rowOffset + cIdx] = charVocab[ch] ?? unkChar;
    }
  }

  return { wordIds, charIds };
}

function softmax(logits: Float32Array | number[]): Float32Array {
  const probs = new Float32Array(logits.length);
  if (logits.length === 0) return probs;

  let maxLogit = -Infinity;
  for (let i = 0; i < logits.length; i++) {
    if (logits[i] > maxLogit) maxLogit = logits[i];
  }

  let sumExp = 0;
  for (let i = 0; i < logits.length; i++) {
    const e = Math.exp(logits[i] - maxLogit);
    probs[i] = e;
    sumExp += e;
  }

  if (sumExp > 0) {
    for (let i = 0; i < probs.length; i++) {
      probs[i] /= sumExp;
    }
  }
  return probs;
}

/**
 * On-device ONNX/LiteRT runtime adapter for trained LIDSNet intent models.
 * Decoupled from any specific native library via OnnxIntentSessionRunner.
 */
export class OnnxIntentClassifierRuntime implements IIntentClassifierRuntime {
  private readonly manifest: LidsNetManifest;
  private readonly runner: OnnxIntentSessionRunner | null;

  constructor(manifest: LidsNetManifest, runner: OnnxIntentSessionRunner | null) {
    this.manifest = manifest;
    this.runner = runner;
  }

  isReady(): boolean {
    return Boolean(this.runner && this.manifest.labels.length > 0);
  }

  getHealth(): IntentClassifierHealth {
    return {
      ready: this.isReady(),
      backend: 'lidsnet-onnx',
      parameterCount: this.manifest.parameterCount,
      modelSizeBytes: this.manifest.sizeBytes,
      vocabSize: Object.keys(this.manifest.wordVocab).length,
    };
  }

  async classify(
    utterance: string,
    options: IntentClassifierOptions = {}
  ): Promise<IntentPrediction | null> {
    if (!this.runner || !this.isReady()) return null;
    if (options.signal?.aborted) return null;

    const start = Date.now();
    const { wordIds, charIds } = tokenizeForLidsNet(utterance, this.manifest);
    const logits = await this.runner.runLogits(
      wordIds,
      charIds,
      this.manifest.maxWords,
      this.manifest.maxCharsPerWord,
      options.signal
    );

    if (options.signal?.aborted || logits.length !== this.manifest.labels.length) {
      return null;
    }

    const probs = softmax(logits);
    let topIdx = -1;
    let topProb = -1;
    let secondIdx = -1;
    let secondProb = -1;

    for (let i = 0; i < probs.length; i++) {
      const p = probs[i];
      if (p > topProb) {
        secondIdx = topIdx;
        secondProb = topProb;
        topIdx = i;
        topProb = p;
      } else if (p > secondProb) {
        secondIdx = i;
        secondProb = p;
      }
    }

    if (topIdx < 0) return null;
    const intentId = this.manifest.labels[topIdx];
    const entry = INTENT_TAXONOMY_BY_ID.get(intentId);
    if (!entry) return null;

    const minConfidence = options.minConfidence ?? 0;
    if (topProb < minConfidence) return null;

    const latencyMs = Math.max(0, Date.now() - start);
    return {
      intentId,
      domain: entry.domain,
      confidence: topProb,
      similarity: topProb,
      latencyMs,
      runnerUp:
        secondIdx >= 0
          ? {
              intentId: this.manifest.labels[secondIdx],
              confidence: secondProb,
            }
          : undefined,
      backend: 'lidsnet-onnx',
    };
  }
}
