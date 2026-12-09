import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { SentenceChunker } from '../src/engine/voice/SentenceChunker';
import {
  LATENCY_SLA,
  calculatePercentiles,
  calculatePercentile,
} from '../src/engine/ai/LatencyMetrics';
import { ModelLifecycleManager } from '../src/engine/ai/ModelLifecycleManager';
import { getRamContextCeiling } from '../src/engine/ai/NativeLlamaRuntime';
import {
  isAdreno600Gpu,
  HardwareAccelerationDetector,
} from '../src/engine/ai/HardwareAccelerationDetector';
import { calculateEffectiveSilenceEndpoint } from '../src/engine/voice/AudioPreprocessor';

describe('Performance & Latency Engineering Matrix (AUDIT-PERF)', () => {
  describe('1. SentenceChunker Abbreviation & Prosodic Phrase Parsing (AUDIT-PERF-002, AUDIT-PERF-003)', () => {
    it('does not split sentences on common abbreviations (Dr., Mr., Mrs., p.m., e.g.)', () => {
      const chunks: string[] = [];
      const chunker = new SentenceChunker((sentence) => chunks.push(sentence));

      chunker.appendToken('Dr. Watson met with Mr. Holmes ');
      chunker.appendToken('at 4 p.m. yesterday. ');
      chunker.appendToken('He arrived on time.');
      chunker.flush();

      assert.equal(chunks.length, 2, 'Should split into exactly 2 full sentences');
      assert.equal(chunks[0], 'Dr. Watson met with Mr. Holmes at 4 p.m. yesterday.');
      assert.equal(chunks[1], 'He arrived on time.');
    });

    it('does not split on decimal numbers, version tags, or percentages', () => {
      const chunks: string[] = [];
      const chunker = new SentenceChunker((sentence) => chunks.push(sentence));

      chunker.appendToken('Pi is approximately 3.14159, and ');
      chunker.appendToken('v1.0 is now released with 84% accuracy. ');
      chunker.appendToken('All tests pass.');
      chunker.flush();

      assert.equal(chunks.length, 2);
      assert.ok(chunks[0].includes('3.14159'));
      assert.ok(chunks[0].includes('v1.0'));
      assert.equal(chunks[1], 'All tests pass.');
    });

    it('handles author initials without premature sentence fragmentation', () => {
      const chunks: string[] = [];
      const chunker = new SentenceChunker((sentence) => chunks.push(sentence));

      chunker.appendToken('The author J. K. Rowling wrote ');
      chunker.appendToken('several popular novels. ');
      chunker.appendToken('They are widely read.');
      chunker.flush();

      assert.equal(chunks.length, 2);
      assert.equal(chunks[0], 'The author J. K. Rowling wrote several popular novels.');
      assert.equal(chunks[1], 'They are widely read.');
    });

    it('splits correctly at quotation marks ending a sentence', () => {
      const chunks: string[] = [];
      const chunker = new SentenceChunker((sentence) => chunks.push(sentence));

      chunker.appendToken('He said, "Hello world!" ');
      chunker.appendToken('Then he left.');
      chunker.flush();

      assert.equal(chunks.length, 2, 'Must split at quotation mark sentence terminus');
      assert.equal(chunks[0], 'He said, "Hello world!"');
      assert.equal(chunks[1], 'Then he left.');
    });

    it('splits correctly at closing parenthesis ending a sentence', () => {
      const chunks: string[] = [];
      const chunker = new SentenceChunker((sentence) => chunks.push(sentence));

      chunker.appendToken('(This is an important note.) ');
      chunker.appendToken('Please review it carefully.');
      chunker.flush();

      assert.equal(chunks.length, 2, 'Must split at closing parenthesis');
      assert.equal(chunks[0], '(This is an important note.)');
      assert.equal(chunks[1], 'Please review it carefully.');
    });

    it('splits non-title abbreviation followed by capitalized word as sentence terminus', () => {
      const chunks: string[] = [];
      const chunker = new SentenceChunker((sentence) => chunks.push(sentence));

      chunker.appendToken('The store closes at 4 p.m. ');
      chunker.appendToken('Please come back tomorrow.');
      chunker.flush();

      assert.equal(chunks.length, 2, 'Must split after p.m. when followed by capitalized sentence');
      assert.equal(chunks[0], 'The store closes at 4 p.m.');
      assert.equal(chunks[1], 'Please come back tomorrow.');
    });

    it('splits single-letter option/choice answers without treating them as initials', () => {
      const chunks: string[] = [];
      const chunker = new SentenceChunker((sentence) => chunks.push(sentence));

      chunker.appendToken('The answer is B. ');
      chunker.appendToken('That is correct.');
      chunker.flush();

      assert.equal(chunks.length, 2, 'Single letter option terminus must split');
      assert.equal(chunks[0], 'The answer is B.');
      assert.equal(chunks[1], 'That is correct.');
    });

    it('emits early phrase at natural clause boundary after 5+ words for rapid TTFA', () => {
      const chunks: string[] = [];
      const chunker = new SentenceChunker((sentence) => chunks.push(sentence));

      // 6 words before the comma
      chunker.appendToken('Because the weather is really nice, ');
      chunker.appendToken('we should consider going outside for a walk.');
      chunker.flush();

      assert.equal(chunks.length, 2, 'Should split at clause comma to feed TTS early');
      assert.equal(chunks[0], 'Because the weather is really nice,');
      assert.equal(chunks[1], 'we should consider going outside for a walk.');
    });

    it('emits early phrase on 8-word fallback boundary if no clause punctuation arrives', () => {
      const chunks: string[] = [];
      const chunker = new SentenceChunker((sentence) => chunks.push(sentence));

      // 8 words streamed before terminal punctuation arrives
      chunker.appendToken('One two three four five six seven eight ');
      assert.equal(chunks.length, 1, 'Should emit 8-word prefix before sentence ends');
      assert.equal(chunks[0], 'One two three four five six seven eight');

      chunker.appendToken('nine ten eleven.');
      chunker.flush();

      assert.equal(chunks.length, 2, 'Should have emitted 2 chunks total');
      assert.equal(chunks[1], 'nine ten eleven.');
    });

    it('clears state on reset() and properly flushes trailing fragments on flush()', () => {
      const chunks: string[] = [];
      const chunker = new SentenceChunker((sentence) => chunks.push(sentence));

      chunker.appendToken('Incomplete fragment without punctuation');
      chunker.reset();
      chunker.flush();
      assert.equal(chunks.length, 0, 'Reset should drop buffered tokens');

      chunker.appendToken('New sentence fragment');
      chunker.flush();
      assert.equal(chunks.length, 1);
      assert.equal(chunks[0], 'New sentence fragment');
    });
  });

  describe('2. Latency Budgets & SLA Verification (AUDIT-PERF-001, AGENTS.md Rule 4)', () => {
    it('verifies strict production latency budgets in LATENCY_SLA', () => {
      assert.equal(LATENCY_SLA.MAX_TTFT_MS, 800, 'TTFT target must be <= 800ms');
      assert.equal(LATENCY_SLA.MAX_TTFA_MS, 1200, 'TTFA target must be <= 1200ms');
      assert.equal(LATENCY_SLA.MAX_E2E_MS, 2500, 'Turnaround SLA must be <= 2500ms');
      assert.equal(LATENCY_SLA.MAX_VAD_MS, 200, 'VAD speech end target must be <= 200ms');
      assert.equal(LATENCY_SLA.MAX_STT_MS, 300, 'STT target must be <= 300ms');
      assert.equal(LATENCY_SLA.MAX_INTENT_ROUTING_MS, 50, 'Intent fast-path routing <= 50ms');
      assert.equal(LATENCY_SLA.MAX_CONTEXT_ASSEMBLY_MS, 30, 'Context assembly <= 30ms');
      assert.equal(LATENCY_SLA.MAX_LOCAL_TOOL_MS, 100, 'Local tool execution <= 100ms');
      assert.equal(LATENCY_SLA.MAX_COLD_START_MS, 1200, 'Cold app startup <= 1200ms');
      assert.equal(LATENCY_SLA.MAX_WARM_START_MS, 400, 'Warm app startup <= 400ms');
      assert.equal(LATENCY_SLA.MIN_TOKENS_PER_SEC, 12, 'ARM64 token generation speed >= 12 tok/s');
      assert.equal(LATENCY_SLA.MAX_PROCESS_RAM_MB, 1600, 'Resident process RAM ceiling <= 1.6GB');
      assert.equal(
        LATENCY_SLA.MAX_MODEL_BUDGET_MB,
        1200,
        'Model memory allocation ceiling <= 1.2GB'
      );
    });

    it('computes exact percentile aggregations (p50, p90, p95, p99)', () => {
      const samples = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
      const percentiles = calculatePercentiles(samples);

      assert.ok(percentiles !== null);
      assert.equal(percentiles.count, 10);
      assert.equal(percentiles.min, 100);
      assert.equal(percentiles.max, 1000);
      assert.equal(percentiles.avg, 550);
      assert.equal(percentiles.p50, 500);
      assert.equal(percentiles.p90, 900);
      assert.equal(percentiles.p95, 1000);
      assert.equal(percentiles.p99, 1000);

      assert.equal(calculatePercentile([], 0.5), null);
      assert.equal(calculatePercentile([450], 0.5), 450);
    });
  });

  describe('3. Memory Ceilings & Dynamic Context Window Scaling (AUDIT-PERF-004, AUDIT-PERF-005)', () => {
    it('enforces total model memory ceiling <= 1200 MB in ModelLifecycleManager', () => {
      const manager = new ModelLifecycleManager();
      assert.ok(manager.canLoadModel(1100), '1100 MB model fits within 1200 MB ceiling');
      assert.ok(!manager.canLoadModel(1300), '1300 MB model violates 1200 MB ceiling');
    });

    it('scales context window dynamically by RAM tier using production getRamContextCeiling', () => {
      // <= 4GB RAM or low-memory: 1536 tokens
      assert.equal(getRamContextCeiling(3000, true), 1536);
      assert.equal(getRamContextCeiling(4096, false), 1536);

      // 6GB RAM (4GB < RAM < 7.5GB): 2048 tokens
      assert.equal(getRamContextCeiling(6000, false), 2048);

      // >= 8GB RAM: 4096 tokens
      assert.equal(getRamContextCeiling(8192, false), 4096);
      assert.equal(getRamContextCeiling(12288, false), 4096);
    });
  });

  describe('4. Hardware Acceleration Fallback Cascade & Adreno 600 Guard (AUDIT-PERF)', () => {
    it('identifies and disables GPU OpenCL acceleration on Adreno 600 series via isAdreno600Gpu', () => {
      const adreno600Names = [
        'Adreno (TM) 640',
        'Qualcomm Adreno 618',
        'Adreno 650 GPU',
        'Adreno 660',
      ];
      const adreno700Names = ['Adreno 730', 'Adreno (TM) 740', 'Adreno 750'];

      for (const gpu of adreno600Names) {
        assert.ok(isAdreno600Gpu(gpu), `${gpu} should trigger Adreno 600 series crash guard`);
      }

      for (const gpu of adreno700Names) {
        assert.ok(!isAdreno600Gpu(gpu), `${gpu} should NOT be blocked by 600 series crash guard`);
      }

      assert.ok(!isAdreno600Gpu(null));
      assert.ok(!isAdreno600Gpu(undefined));
      assert.ok(!isAdreno600Gpu('Mali-G78'));
    });

    it('detectCapabilities enforces priority hierarchy (GPU -> NPU -> CPU)', async () => {
      const result = await HardwareAccelerationDetector.detectCapabilities(true);
      assert.ok(Array.isArray(result.availableBackends));
      assert.ok(result.availableBackends.length >= 3);

      const priorities = result.availableBackends.map((b) => b.priority);
      assert.deepEqual(
        priorities,
        [1, 2, 3],
        'Priorities must follow GPU (1) -> NPU (2) -> CPU (3)'
      );
    });
  });

  describe('5. VAD Silence Endpointing & Adaptive Turn-Taking Tuning (AUDIT-PERF-001)', () => {
    it('evaluates adaptive silence endpointing logic via calculateEffectiveSilenceEndpoint', () => {
      const noiseFloor = 100;

      // Utterance < 2000ms: requires full 220ms of silence
      assert.equal(calculateEffectiveSilenceEndpoint(1500, 80, noiseFloor, 220), 220);

      // Utterance >= 2000ms with energy below noise floor * 1.2: finalizes at 180ms
      assert.equal(calculateEffectiveSilenceEndpoint(2500, 110, noiseFloor, 220), 180);

      // Utterance >= 2000ms but energy still high: waits for full 220ms
      assert.equal(calculateEffectiveSilenceEndpoint(2500, 250, noiseFloor, 220), 220);
    });
  });
});
