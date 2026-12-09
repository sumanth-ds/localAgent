// tests/unit/TranscriptionController.test.ts
// Unit tests for the most critical dictation component.
// Run with: node --import tsx --test tests/unit/TranscriptionController.test.ts

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

// NOTE: Since TranscriptionController is Kotlin, this file documents the
// equivalent JS-layer test logic and serves as the specification for the
// integration test via JUnit (see android/.../dictation/ for Kotlin tests).
// A JS simulation is provided here for the commit/provisional algorithm.

// ─── JS simulation of TranscriptionController (spec-equivalent) ──────────────

const STABILITY_THRESHOLD = 2;

class TranscriptionControllerSim {
  private committedWords: string[] = [];
  private segmentStartWordIndex = 0;
  private provisionalText = '';
  private previousHypothesis = '';
  private wordStabilityCounts: number[] = [];
  private previousWords: string[] = [];

  onInferenceResult(fullHypothesis: string): {
    newlyCommittedWords: string;
    updatedProvisional: string;
  } | null {
    const trimmed = fullHypothesis.trim();
    if (!trimmed || trimmed === this.previousHypothesis) return null;

    const newWords = trimmed.split(/\s+/).filter(Boolean);
    const segmentCommittedCount = this.committedWords.length - this.segmentStartWordIndex;

    // Align with current segment's committed words
    if (segmentCommittedCount > 0) {
      for (let i = 0; i < segmentCommittedCount; i++) {
        const c = (this.committedWords[this.segmentStartWordIndex + i] ?? '')
          .toLowerCase()
          .replace(/[.,!?;:]$/, '');
        const n = (newWords[i] ?? '').toLowerCase().replace(/[.,!?;:]$/, '');
        if (c !== n) {
          // Diverged — update provisional only
          this.provisionalText = newWords.slice(segmentCommittedCount).join(' ');
          this.previousHypothesis = trimmed;
          return { newlyCommittedWords: '', updatedProvisional: this.provisionalText };
        }
      }
    }

    const candidateWords = newWords.slice(segmentCommittedCount);

    // Resize stability tracking
    while (this.wordStabilityCounts.length < candidateWords.length) {
      this.wordStabilityCounts.push(0);
      this.previousWords.push('');
    }
    while (this.wordStabilityCounts.length > candidateWords.length) {
      this.wordStabilityCounts.pop();
      this.previousWords.pop();
    }

    // Update stability counts
    for (let i = 0; i < candidateWords.length; i++) {
      const word = candidateWords[i]!.toLowerCase().replace(/[.,!?;:]$/, '');
      const prev = (this.previousWords[i] ?? '').toLowerCase().replace(/[.,!?;:]$/, '');
      if (word === prev) {
        this.wordStabilityCounts[i] = (this.wordStabilityCounts[i] ?? 0) + 1;
      } else {
        this.wordStabilityCounts[i] = 1;
        this.previousWords[i] = candidateWords[i]!;
      }
    }

    // Find contiguous stable count
    let stableCount = 0;
    for (const count of this.wordStabilityCounts) {
      if ((count ?? 0) >= STABILITY_THRESHOLD) stableCount++;
      else break;
    }

    const newlyCommitted = candidateWords.slice(0, stableCount);
    const remaining = candidateWords.slice(stableCount);

    this.committedWords.push(...newlyCommitted);
    this.wordStabilityCounts = this.wordStabilityCounts.slice(stableCount);
    this.previousWords = this.previousWords.slice(stableCount);

    this.provisionalText = remaining.join(' ');
    this.previousHypothesis = trimmed;

    const prefix =
      this.committedWords.length > newlyCommitted.length && newlyCommitted.length > 0 ? ' ' : '';
    return {
      newlyCommittedWords: newlyCommitted.length > 0 ? `${prefix}${newlyCommitted.join(' ')}` : '',
      updatedProvisional: this.provisionalText,
    };
  }

  commitSegment(): string {
    const remaining = this.provisionalText.trim();
    const remainingWords = remaining ? remaining.split(/\s+/).filter(Boolean) : [];
    if (remainingWords.length > 0) {
      this.committedWords.push(...remainingWords);
    }
    const prefix =
      this.committedWords.length > remainingWords.length && remainingWords.length > 0 ? ' ' : '';
    this.provisionalText = '';
    this.wordStabilityCounts = [];
    this.previousWords = [];
    this.previousHypothesis = '';
    this.segmentStartWordIndex = this.committedWords.length;
    return remaining ? `${prefix}${remaining}` : '';
  }

  finalize(): string {
    const result = this.commitSegment();
    this.segmentStartWordIndex = 0;
    return result;
  }

  getCommittedText(): string {
    return this.committedWords.join(' ');
  }

  reset(): void {
    this.committedWords = [];
    this.segmentStartWordIndex = 0;
    this.provisionalText = '';
    this.previousHypothesis = '';
    this.wordStabilityCounts = [];
    this.previousWords = [];
  }
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('TranscriptionController — core deduplication', () => {
  let controller: TranscriptionControllerSim;

  beforeEach(() => {
    controller = new TranscriptionControllerSim();
  });

  describe('duplicate-prevention (the critical bug)', () => {
    it('does NOT produce duplicate text from successive inferences', () => {
      // The core scenario from the architecture document
      const committed: string[] = [];

      const r1 = controller.onInferenceResult('I want to meet');
      if (r1?.newlyCommittedWords) committed.push(r1.newlyCommittedWords.trim());

      const r2 = controller.onInferenceResult('I want to meet you');
      if (r2?.newlyCommittedWords) committed.push(r2.newlyCommittedWords.trim());

      const r3 = controller.onInferenceResult('I want to meet you tomorrow');
      if (r3?.newlyCommittedWords) committed.push(r3.newlyCommittedWords.trim());

      const finalText = committed.join(' ') + ' ' + controller.finalize();
      const normalized = finalText.trim().replace(/\s+/g, ' ');

      // Must NOT be: "I want to meet I want to meet you I want to meet you tomorrow"
      assert.equal(normalized, 'I want to meet you tomorrow');
    });

    it('returns null for identical consecutive hypotheses', () => {
      controller.onInferenceResult('hello world');
      const result = controller.onInferenceResult('hello world');
      assert.equal(result, null);
    });

    it('returns null for empty hypothesis', () => {
      const result = controller.onInferenceResult('');
      assert.equal(result, null);
    });
  });

  describe('stable word detection', () => {
    it('requires STABILITY_THRESHOLD appearances before committing', () => {
      // First appearance — provisional only
      const r1 = controller.onInferenceResult('hello');
      assert.equal(r1?.newlyCommittedWords, '');
      assert.equal(r1?.updatedProvisional, 'hello');

      // Second appearance — now stable, should commit
      const r2 = controller.onInferenceResult('hello world');
      assert.equal(r2?.newlyCommittedWords.trim(), 'hello');
      assert.equal(r2?.updatedProvisional, 'world');
    });

    it('resets stability counter when a word changes at a position', () => {
      controller.onInferenceResult('hello');
      // Word at position 0 changes from 'hello' to 'help' -> count resets to 1
      const r2 = controller.onInferenceResult('help');
      assert.equal(r2?.newlyCommittedWords, '');
      // 2nd consecutive appearance of 'help' -> reaches STABILITY_THRESHOLD (2) and commits
      const r3 = controller.onInferenceResult('help me');
      assert.equal(r3?.newlyCommittedWords.trim(), 'help');
      assert.equal(r3?.updatedProvisional, 'me');
    });
  });

  describe('finalize()', () => {
    it('commits remaining provisional text on session end', () => {
      controller.onInferenceResult('hello');
      const finalText = controller.finalize();
      assert.equal(finalText.trim(), 'hello');
    });

    it('returns empty string when nothing is provisional', () => {
      const finalText = controller.finalize();
      assert.equal(finalText.trim(), '');
    });
  });

  describe('reset()', () => {
    it('clears all state between sessions', () => {
      controller.onInferenceResult('some text');
      controller.onInferenceResult('some text here');
      controller.reset();

      const r = controller.onInferenceResult('new session');
      assert.equal(controller.getCommittedText(), '');
      assert.equal(r?.updatedProvisional, 'new session');
    });
  });

  describe('edge cases', () => {
    it('handles single-word utterances', () => {
      controller.onInferenceResult('yes');
      const r2 = controller.onInferenceResult('yes');
      assert.equal(r2, null); // identical, no delta

      const r3 = controller.onInferenceResult('yes.');
      // Punctuation-normalized 'yes.' matches 'yes' -> reaches stability threshold and commits
      assert.equal(r3?.newlyCommittedWords.trim(), 'yes.');
      const finalText = controller.finalize();
      assert.equal(finalText.trim(), '');
      assert.equal(controller.getCommittedText(), 'yes.');
    });

    it('handles long sentences without duplicates', () => {
      const words = ['The', 'quick', 'brown', 'fox', 'jumps', 'over', 'the', 'lazy', 'dog'];
      const allCommitted: string[] = [];

      for (let i = 2; i <= words.length; i++) {
        const hypothesis = words.slice(0, i).join(' ');
        const result = controller.onInferenceResult(hypothesis);
        if (result?.newlyCommittedWords) {
          allCommitted.push(result.newlyCommittedWords.trim());
        }
      }
      const final = controller.finalize();
      if (final.trim()) allCommitted.push(final.trim());

      const result = allCommitted.join(' ').replace(/\s+/g, ' ').trim();
      assert.equal(result, 'The quick brown fox jumps over the lazy dog');
    });

    it('preserves committed text and transcribes cleanly across silence gaps via commitSegment()', () => {
      // Segment 1 before pause
      controller.onInferenceResult('Hello world');
      const gap1 = controller.commitSegment();
      assert.equal(gap1, 'Hello world');
      assert.equal(controller.getCommittedText(), 'Hello world');

      // Segment 2 after user takes a gap
      const r2 = controller.onInferenceResult('how are');
      assert.equal(r2?.newlyCommittedWords, '');
      assert.equal(r2?.updatedProvisional, 'how are');

      const r3 = controller.onInferenceResult('how are you');
      assert.equal(r3?.newlyCommittedWords, ' how are');
      assert.equal(r3?.updatedProvisional, 'you');

      // User taps stop
      const finalText = controller.finalize();
      assert.equal(finalText, ' you');
      assert.equal(controller.getCommittedText(), 'Hello world how are you');
    });
  });
});
