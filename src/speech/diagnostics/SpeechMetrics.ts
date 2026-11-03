/**
 * @file SpeechMetrics.ts
 * @description Performance and accuracy metrics for speech recognition sessions.
 * Implements Real-Time Factor (RTF) and Word Error Rate (WER) calculations.
 */

import type { SpeechEngineId } from '../contracts/SpeechResult';
import type { SpeechErrorCode } from '../contracts/SpeechError';

export type SpeechSessionMetrics = {
  sessionId: string;
  engineId: SpeechEngineId;
  language: string;
  modelId?: string;
  initializationMs: number;
  timeToFirstPartialMs?: number;
  finalizationLatencyMs?: number;
  audioDurationMs?: number;
  processingTimeMs?: number;
  rtf?: number;
  peakMemoryMb?: number;
  wordErrorRate?: number;
  errorCode?: SpeechErrorCode;
  startedAt: number;
  endedAt?: number;
};

/**
 * Computes the Real-Time Factor (RTF).
 * Formula: RTF = Processing Time / Audio Duration.
 * A value < 1.0 indicates faster-than-real-time performance.
 */
export function computeRTF(processingMs: number, audioDurationMs: number): number {
  if (audioDurationMs <= 0) return 0;
  return Number((processingMs / audioDurationMs).toFixed(4));
}

/**
 * Computes Word Error Rate (WER) using Levenshtein distance on tokenized word sequences.
 * Formula: WER = (Substitutions + Deletions + Insertions) / Total Reference Words
 *
 * @param hypothesis The recognized transcript text.
 * @param reference  The ground truth reference text.
 * @returns WER as a float (e.g. 0.05 for 5% error, capped at 1.0+ for severe insertions).
 */
export function computeWER(hypothesis: string, reference: string): number {
  const normalize = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^\w\s]|_/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const hypWords = normalize(hypothesis).split(' ').filter(Boolean);
  const refWords = normalize(reference).split(' ').filter(Boolean);

  if (refWords.length === 0) {
    return hypWords.length === 0 ? 0 : 1;
  }

  // Levenshtein distance matrix
  const d: number[][] = [];
  for (let i = 0; i <= refWords.length; i++) {
    d[i] = [i];
  }
  for (let j = 0; j <= hypWords.length; j++) {
    d[0][j] = j;
  }

  for (let i = 1; i <= refWords.length; i++) {
    for (let j = 1; j <= hypWords.length; j++) {
      if (refWords[i - 1] === hypWords[j - 1]) {
        d[i][j] = d[i - 1][j - 1];
      } else {
        const substitution = d[i - 1][j - 1] + 1;
        const insertion = d[i][j - 1] + 1;
        const deletion = d[i - 1][j] + 1;
        d[i][j] = Math.min(substitution, insertion, deletion);
      }
    }
  }

  const editDistance = d[refWords.length][hypWords.length];
  return Number((editDistance / refWords.length).toFixed(4));
}
