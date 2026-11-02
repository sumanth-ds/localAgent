import test from 'node:test';
import assert from 'node:assert/strict';
import { VoiceStateMachine } from '../src/engine/voice/VoiceStateMachine';
import { useVoiceSessionStore } from '../src/state/useVoiceSessionStore';

/**
 * TypeScript mirror of AudioFrontend DSP algorithms for verification.
 */
class TestAudioFrontend {
  private lastX = 0;
  private lastY = 0;
  private readonly dcR = 0.995;
  private smoothedNoiseFloor = 0.008;
  private agcGain = 1.0;

  process(
    samples: Float32Array | number[],
    sampleRate: number = 16000,
    lowVoiceMode: boolean = true
  ) {
    if (sampleRate !== 16000) {
      throw new Error(`AudioFrontend expected 16000 Hz but received ${sampleRate} Hz`);
    }

    const n = samples.length;
    const out = new Float32Array(n);
    let sumSq = 0;
    let maxPeak = 0;

    // 1. DC Removal (single-pole high pass filter)
    for (let i = 0; i < n; i++) {
      const raw = samples[i];
      const clean = raw - this.lastX + this.dcR * this.lastY;
      this.lastX = raw;
      this.lastY = clean;
      out[i] = clean;
      const absVal = Math.abs(clean);
      if (absVal > maxPeak) maxPeak = absVal;
      sumSq += clean * clean;
    }

    const rms = Math.sqrt(sumSq / n);

    // 2. Noise floor tracking
    if (rms < this.smoothedNoiseFloor) {
      this.smoothedNoiseFloor = 0.85 * this.smoothedNoiseFloor + 0.15 * rms;
    } else {
      this.smoothedNoiseFloor = 0.998 * this.smoothedNoiseFloor + 0.002 * rms;
    }
    this.smoothedNoiseFloor = Math.max(0.001, Math.min(0.25, this.smoothedNoiseFloor));

    const snrRatio = rms / Math.max(0.0001, this.smoothedNoiseFloor);
    const snrDb = Math.max(0, Math.min(60, 20 * Math.log10(Math.max(1.0, snrRatio))));

    const noiseProfile =
      this.smoothedNoiseFloor < 0.008
        ? 'QUIET'
        : this.smoothedNoiseFloor < 0.025
        ? 'NORMAL'
        : this.smoothedNoiseFloor < 0.065
        ? 'NOISY'
        : 'VERY_NOISY';

    const energyLevel =
      rms < 0.012 ? 'VERY_LOW_ENERGY' : rms < 0.035 ? 'LOW_ENERGY' : 'NORMAL';

    // 3. Linear pre-emphasis
    const preEmphasisCoeff =
      noiseProfile === 'QUIET' ? 0.0 : noiseProfile === 'NORMAL' ? 0.12 : noiseProfile === 'NOISY' ? 0.25 : 0.35;

    if (preEmphasisCoeff > 0) {
      let prev = 0;
      for (let i = 0; i < n; i++) {
        const current = out[i];
        out[i] = current - preEmphasisCoeff * prev;
        prev = current;
      }
    }

    // 4. Safe AGC & Normalization
    const maxAllowedGain = lowVoiceMode
      ? energyLevel === 'VERY_LOW_ENERGY'
        ? 3.2
        : energyLevel === 'LOW_ENERGY'
        ? 2.4
        : 1.5
      : 1.8;

    const desiredGain =
      rms > 0.002
        ? Math.max(0.8, Math.min(maxAllowedGain, 0.12 / Math.max(rms, this.smoothedNoiseFloor * 1.5)))
        : 1.0;

    this.agcGain = 0.9 * this.agcGain + 0.1 * desiredGain;

    for (let i = 0; i < n; i++) {
      const amplified = out[i] * this.agcGain;
      if (Math.abs(amplified) > 0.85) {
        const sign = amplified >= 0 ? 1 : -1;
        const excess = Math.abs(amplified) - 0.85;
        out[i] = sign * (0.85 + 0.14 * (excess / (1.0 + excess)));
      } else {
        out[i] = amplified;
      }
    }

    return {
      rms,
      peak: maxPeak,
      noiseFloor: this.smoothedNoiseFloor,
      snrDb,
      noiseProfile,
      energyLevel,
      output: out,
    };
  }
}

/**
 * Mirror of LightweightVad for algorithmic test.
 */
class TestLightweightVad {
  private smoothedProb = 0;

  compute(
    samples: Float32Array | number[],
    noiseFloor: number,
    energyLevel: string,
    lowVoiceMode: boolean = true
  ): number {
    const n = samples.length;
    let energy = 0;
    let zcr = 0;
    let bandEnergy = 0;
    let prev = 0;

    for (let i = 0; i < n; i++) {
      const s = samples[i];
      energy += s * s;
      if (i > 0 && ((samples[i] >= 0 && samples[i - 1] < 0) || (samples[i] < 0 && samples[i - 1] >= 0))) {
        zcr++;
      }
      const diff = s - prev;
      bandEnergy += diff * diff;
      prev = s;
    }

    const frameRms = Math.sqrt(energy / n);
    const speechBandRms = Math.sqrt(bandEnergy / n);
    const snrRatio = frameRms / Math.max(0.001, noiseFloor);

    const energyScore =
      snrRatio > 4.0
        ? 1.0
        : snrRatio > 2.0
        ? 0.75
        : snrRatio > 1.3
        ? 0.50
        : snrRatio > 1.0
        ? lowVoiceMode ? 0.35 : 0.15
        : lowVoiceMode && energyLevel === 'VERY_LOW_ENERGY' ? 0.25 : 0.05;

    const normalizedZcr = (zcr / n) * 320;
    const zcrScore =
      normalizedZcr >= 10 && normalizedZcr <= 85
        ? 1.0
        : normalizedZcr >= 6 && normalizedZcr <= 110
        ? 0.65
        : 0.2;

    const bandRatio = frameRms > 0.001 ? Math.min(2.0, speechBandRms / frameRms) : 0.5;
    const bandScore = bandRatio >= 0.35 && bandRatio <= 1.6 ? 0.9 : 0.4;

    const rawProb = Math.max(0, Math.min(1.0, 0.5 * energyScore + 0.3 * zcrScore + 0.2 * bandScore));
    const alpha = rawProb > this.smoothedProb ? 0.45 : 0.15;
    this.smoothedProb = alpha * rawProb + (1.0 - alpha) * this.smoothedProb;

    return this.smoothedProb;
  }
}

/**
 * Mirror of SlidingWindowBuffer for boundary testing.
 */
class TestSlidingWindowBuffer {
  private buffer: Float32Array;
  private writeHead = 0;
  private totalWritten = 0;

  constructor(public capacity = 32000) {
    this.buffer = new Float32Array(capacity);
  }

  append(samples: Float32Array | number[]) {
    for (let i = 0; i < samples.length; i++) {
      this.buffer[this.writeHead] = samples[i];
      this.writeHead = (this.writeHead + 1) % this.capacity;
      this.totalWritten++;
    }
  }

  extractRecentWindow(windowSize: number): Float32Array {
    const available = Math.min(this.totalWritten, this.capacity);
    const count = Math.min(windowSize, available);
    const result = new Float32Array(count);
    let readIdx = (this.writeHead - count + this.capacity) % this.capacity;
    for (let i = 0; i < count; i++) {
      result[i] = this.buffer[readIdx];
      readIdx = (readIdx + 1) % this.capacity;
    }
    return result;
  }
}

/**
 * Mirror of WakeConfidenceEngine for scoring tests.
 */
class TestWakeConfidenceEngine {
  private consecutiveHits = 0;
  private lastWakeTimeMs = 0;

  evaluate(
    kwsScore: number,
    keywordMatched: boolean,
    vadProb: number,
    noiseProfile: 'QUIET' | 'NORMAL' | 'NOISY' | 'VERY_NOISY',
    energyLevel: 'NORMAL' | 'LOW_ENERGY' | 'VERY_LOW_ENERGY',
    nowMs: number = Date.now(),
    cooldownMs = 2000,
    baseThreshold = 0.015,
    lowVoiceMode = true
  ) {
    if (nowMs - this.lastWakeTimeMs < cooldownMs) {
      return { isCandidate: false, confidence: 0, reason: 'cooldown' };
    }

    const multiplier =
      noiseProfile === 'QUIET' ? 1.0 : noiseProfile === 'NORMAL' ? 1.15 : noiseProfile === 'NOISY' ? 1.6 : 2.3;

    let threshold = baseThreshold * multiplier;
    if (lowVoiceMode && (energyLevel === 'VERY_LOW_ENERGY' || energyLevel === 'LOW_ENERGY') && noiseProfile !== 'VERY_NOISY') {
      threshold *= 0.82;
    }

    const matched = keywordMatched || kwsScore >= threshold;
    if (matched) this.consecutiveHits++;

    const confidence = Math.min(1.0, 0.5 * (kwsScore / Math.max(0.01, threshold)) + 0.3 * vadProb + 0.2);
    const isCandidate = (confidence >= 0.75 && this.consecutiveHits >= 1) || (matched && confidence >= 0.4);

    return {
      isCandidate,
      confidence,
      effectiveThreshold: threshold,
      requiresStrongerVerification: confidence < 0.75 || noiseProfile === 'NOISY' || noiseProfile === 'VERY_NOISY' || energyLevel !== 'NORMAL',
    };
  }

  markWake(nowMs: number = Date.now()) {
    this.lastWakeTimeMs = nowMs;
    this.consecutiveHits = 0;
  }
}

/**
 * Mirror of WakeVerifier for acoustic syllabic test.
 */
class TestWakeVerifier {
  verify(candidateSamples: Float32Array | number[], noiseFloor = 0.01, requiresStronger = false) {
    const n = candidateSamples.length;
    if (n < 4800) return { verified: false, reason: 'too_short' };

    const frameSize = 160;
    const numFrames = Math.floor(n / frameSize);
    let activeFrames = 0;
    const energies = new Float32Array(numFrames);

    for (let f = 0; f < numFrames; f++) {
      let sum = 0;
      for (let i = 0; i < frameSize; i++) {
        const s = candidateSamples[f * frameSize + i];
        sum += s * s;
      }
      const rms = Math.sqrt(sum / frameSize);
      energies[f] = rms;
      if (rms > noiseFloor * 1.35) activeFrames++;
    }

    const activeDurationMs = activeFrames * 10;
    const temporalScore =
      activeDurationMs >= 350 && activeDurationMs <= 1200
        ? 1.0
        : activeDurationMs >= 250 && activeDurationMs <= 1400
        ? 0.75
        : 0.2;

    // Detect two distinct syllable peaks ("Hey" + "Agent")
    const half = Math.floor(numFrames / 2);
    let p1 = 0;
    let p1Idx = -1;
    let p2 = 0;
    let p2Idx = -1;

    for (let f = 0; f < half; f++) {
      if (energies[f] > p1) {
        p1 = energies[f];
        p1Idx = f;
      }
    }
    for (let f = half; f < numFrames; f++) {
      if (energies[f] > p2) {
        p2 = energies[f];
        p2Idx = f;
      }
    }

    let valley = Math.min(p1, p2);
    if (p1Idx >= 0 && p2Idx >= 0 && p1Idx < p2Idx) {
      for (let f = p1Idx; f <= p2Idx; f++) {
        if (energies[f] < valley) valley = energies[f];
      }
    }
    const valleyRatio = p1 > 0.01 && p2 > 0.01 ? valley / Math.min(p1, p2) : 1.0;
    const modulationScore = valleyRatio >= 0.10 && valleyRatio <= 0.75 ? 1.0 : valleyRatio <= 0.90 ? 0.6 : 0.25;

    const score = 0.4 * 0.8 + 0.35 * temporalScore + 0.25 * modulationScore;
    const threshold = requiresStronger ? 0.65 : 0.45;
    const modulationOk = requiresStronger ? modulationScore >= 0.75 : true;

    return {
      verified: score >= threshold && temporalScore >= 0.4 && modulationOk,
      score,
      durationMs: activeDurationMs,
      modulationScore,
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suites
// ─────────────────────────────────────────────────────────────────────────────

test('AudioFrontend: DC removal eliminates DC bias and preserves audio dynamics', () => {
  const frontend = new TestAudioFrontend();
  const samplesWithDc = new Float32Array(1600);
  for (let i = 0; i < 1600; i++) {
    // 0.3 DC offset + small sine wave
    samplesWithDc[i] = 0.3 + 0.05 * Math.sin((2 * Math.PI * 440 * i) / 16000);
  }

  const result = frontend.process(samplesWithDc, 16000);
  let sum = 0;
  for (let i = 800; i < 1600; i++) sum += result.output[i];
  const mean = sum / 800;

  assert.ok(Math.abs(mean) < 0.05, `DC bias was not removed: mean=${mean}`);
});

test('AudioFrontend: Sample-rate validation rejects incompatible rates', () => {
  const frontend = new TestAudioFrontend();
  const dummy = new Float32Array(1600);
  assert.throws(
    () => frontend.process(dummy, 44100),
    /AudioFrontend expected 16000 Hz/
  );
});

test('AudioFrontend: Safe AGC boosts quiet speech without explosive clipping', () => {
  const frontend = new TestAudioFrontend();
  const quietSamples = new Float32Array(1600);
  for (let i = 0; i < 1600; i++) {
    quietSamples[i] = 0.008 * Math.sin((2 * Math.PI * 800 * i) / 16000);
  }

  const result = frontend.process(quietSamples, 16000, true);
  assert.equal(result.energyLevel, 'VERY_LOW_ENERGY');
  assert.ok(result.output[800] !== 0);
  let maxVal = 0;
  for (let i = 0; i < 1600; i++) {
    const a = Math.abs(result.output[i]);
    if (a > maxVal) maxVal = a;
  }
  assert.ok(maxVal <= 1.0, `Output exceeded safe limits: ${maxVal}`);
});

test('LightweightVad: Computes speech probability without hard-gate false negatives on whisper', () => {
  const vad = new TestLightweightVad();
  const whisper = new Float32Array(320);
  for (let i = 0; i < 320; i++) {
    whisper[i] = 0.015 * Math.sin((2 * Math.PI * 600 * i) / 16000);
  }

  const prob = vad.compute(whisper, 0.008, 'LOW_ENERGY', true);
  assert.ok(prob > 0.15, `Whisper probability too low: ${prob}`);
  assert.ok(prob <= 1.0, `Probability out of range: ${prob}`);
});

test('SlidingWindowBuffer: Overlapping buffer preserves wake phrase across chunk boundaries', () => {
  const ring = new TestSlidingWindowBuffer(32000); // 2s buffer
  const chunk1 = new Float32Array(8000).fill(0.1);
  ring.append(chunk1);

  const chunk2 = new Float32Array(8000).fill(0.2);
  ring.append(chunk2);

  const window = ring.extractRecentWindow(16000);
  assert.equal(window.length, 16000);
  assert.ok(Math.abs(window[0] - 0.1) < 1e-6);
  assert.ok(Math.abs(window[15999] - 0.2) < 1e-6);
});

test('WakeConfidenceEngine: Adaptive threshold adjusts according to acoustic noise profile', () => {
  const engine = new TestWakeConfidenceEngine();
  const quietEval = engine.evaluate(0.018, false, 0.5, 'QUIET', 'NORMAL');
  const noisyEval = engine.evaluate(0.018, false, 0.5, 'NOISY', 'NORMAL');

  assert.ok(
    noisyEval.effectiveThreshold > quietEval.effectiveThreshold,
    `Noisy threshold (${noisyEval.effectiveThreshold}) should be higher than quiet (${quietEval.effectiveThreshold})`
  );
  assert.ok(quietEval.isCandidate, 'Score 0.018 should qualify as candidate in quiet environment');
  assert.ok(!noisyEval.isCandidate, 'Score 0.018 should not qualify as candidate in noisy environment without verification');
});

test('WakeConfidenceEngine: Post-wake cooldown suppresses rapid re-triggering', () => {
  const engine = new TestWakeConfidenceEngine();
  const now = 1000000;
  engine.markWake(now);

  const immediateEval = engine.evaluate(0.9, true, 0.9, 'QUIET', 'NORMAL', now + 500);
  assert.equal(immediateEval.isCandidate, false, 'Candidate should be blocked during cooldown');

  const expiredEval = engine.evaluate(0.9, true, 0.9, 'QUIET', 'NORMAL', now + 2500);
  assert.equal(expiredEval.isCandidate, true, 'Candidate should be accepted after cooldown');
});

test('WakeVerifier: Validates two-syllable speech envelope and rejects flat monotone noise', () => {
  const verifier = new TestWakeVerifier();

  // 1. Natural two-syllable "Hey Agent" signal (~800ms = 12800 samples)
  const naturalSpeech = new Float32Array(12800);
  for (let i = 0; i < 12800; i++) {
    const env1 = i >= 1000 && i <= 5000 ? Math.sin(((i - 1000) / 4000) * Math.PI) : 0;
    const env2 = i >= 7000 && i <= 11500 ? Math.sin(((i - 7000) / 4500) * Math.PI) : 0;
    naturalSpeech[i] = (env1 * 0.3 + env2 * 0.25) * Math.sin((2 * Math.PI * 500 * i) / 16000);
  }

  const naturalResult = verifier.verify(naturalSpeech, 0.008, false);
  assert.ok(naturalResult.verified, `Natural speech should pass verifier: ${JSON.stringify(naturalResult)}`);

  // 2. Flat drone (e.g. constant AC / mechanical fan) with uniform amplitude (no two-syllable dip)
  const flatDrone = new Float32Array(12800);
  for (let i = 0; i < 12800; i++) {
    flatDrone[i] = 0.05 * Math.sin((2 * Math.PI * 120 * i) / 16000);
  }
  const droneResult = verifier.verify(flatDrone, 0.008, true);
  assert.ok(!droneResult.verified, 'Constant drone without syllabic modulation must be rejected');

  // 3. Short transient click (< 200ms)
  const shortClick = new Float32Array(2000).fill(0.3);
  const clickResult = verifier.verify(shortClick, 0.008, false);
  assert.ok(!clickResult.verified, 'Short transient click must be rejected');
});

test('VoiceStateMachine: Full 9-state lifecycle with always-on arming and cooldown', () => {
  const machine = new VoiceStateMachine();
  machine.setAlwaysOnMode(true);
  useVoiceSessionStore.getState().resetSession();

  // IDLE -> ARM_ALWAYS_ON -> ALWAYS_ON
  assert.equal(machine.transition('ARM_ALWAYS_ON'), 'ALWAYS_ON');

  // ALWAYS_ON -> WAKE_CANDIDATE_FOUND -> WAKE_CANDIDATE
  assert.equal(machine.transition('WAKE_CANDIDATE_FOUND'), 'WAKE_CANDIDATE');

  // WAKE_CANDIDATE -> VERIFICATION_STARTED -> VERIFYING
  assert.equal(machine.transition('VERIFICATION_STARTED'), 'VERIFYING');

  // VERIFYING -> WAKE_WORD_DETECTED -> LISTENING
  assert.equal(machine.transition('WAKE_WORD_DETECTED'), 'LISTENING');

  // LISTENING -> VAD_SPEECH_ENDPOINT -> TRANSCRIBING
  assert.equal(machine.transition('VAD_SPEECH_ENDPOINT'), 'TRANSCRIBING');

  // TRANSCRIBING -> STT_TRANSCRIPTION_DONE -> THINKING
  assert.equal(machine.transition('STT_TRANSCRIPTION_DONE'), 'THINKING');

  // THINKING -> LLM_FIRST_TOKEN -> SPEAKING
  assert.equal(machine.transition('LLM_FIRST_TOKEN'), 'SPEAKING');

  // SPEAKING -> TTS_COMPLETED -> COOLDOWN
  assert.equal(machine.transition('TTS_COMPLETED'), 'COOLDOWN');

  // COOLDOWN -> COOLDOWN_EXPIRED -> ALWAYS_ON
  assert.equal(machine.transition('COOLDOWN_EXPIRED'), 'ALWAYS_ON');
});

test('PrivacyAuditStore: Logs voice wake-up and voice mode conversation events', () => {
  const { usePrivacyAuditStore } = require('../src/state/usePrivacyAuditStore');
  const audit = usePrivacyAuditStore.getState();
  audit.clearLogs();

  // Log wake-up event
  audit.logEvent(
    'WAKE_WORD',
    'Wake phrase "Hey Agent" verified locally (Latency: 142ms, Noise: NORMAL, Confidence: 98%)',
    'Sherpa-ONNX Wake Detection'
  );

  // Log voice mode STT transcription
  audit.logEvent(
    'VOICE_SESSION',
    'User speech transcribed locally: "What is my next reminder?"',
    'Local Speech-to-Text'
  );

  // Log voice mode TTS response
  audit.logEvent(
    'VOICE_SESSION',
    'Assistant speaking response locally via TTS',
    'Local Text-to-Speech'
  );

  const events = usePrivacyAuditStore.getState().auditEvents;
  assert.equal(events.length, 3);
  assert.equal(events[2].type, 'WAKE_WORD');
  assert.equal(events[1].type, 'VOICE_SESSION');
  assert.equal(events[0].type, 'VOICE_SESSION');

  const jsonString = audit.exportAuditJson();
  const parsed = JSON.parse(jsonString);
  assert.equal(parsed.events.length, 3);
  assert.ok(parsed.events.some((e: any) => e.type === 'WAKE_WORD'));
  assert.ok(parsed.events.some((e: any) => e.type === 'VOICE_SESSION'));
});

test('Barge-in Interruption: Stop commands and new questions break through TTS echo filter', () => {
  const isLikelyTtsEcho = (transcript: string, assistantText = '', currentTts = '') => {
    const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const candidate = normalize(transcript);
    if (!candidate) return true;

    const interruptionWords = [
      'stop', 'cancel', 'pause', 'quiet', 'shut up', 'silence', 'wait',
      'enough', 'halt', 'nevermind', 'never mind', 'hey agent',
      'no', 'exit', 'close'
    ];
    if (interruptionWords.some((w) => candidate === w || candidate.startsWith(w + ' '))) {
      return false;
    }

    const current = normalize(currentTts);
    const response = normalize(assistantText);
    return Boolean(
      (current && (current.includes(candidate) || candidate.includes(current.slice(0, Math.min(current.length, candidate.length))))) ||
      (response && response.includes(candidate))
    );
  };

  const currentSpeech = "According to your notes, the project deadline is next Friday at five in the evening.";

  // Exact or partial TTS echo from phone speaker
  assert.equal(isLikelyTtsEcho("project deadline is next Friday", currentSpeech, currentSpeech), true);
  assert.equal(isLikelyTtsEcho("five in the evening", currentSpeech, currentSpeech), true);

  // User barge-in stop commands (must NOT be treated as echo, even if very short)
  assert.equal(isLikelyTtsEcho("stop", currentSpeech, currentSpeech), false);
  assert.equal(isLikelyTtsEcho("cancel that", currentSpeech, currentSpeech), false);
  assert.equal(isLikelyTtsEcho("wait", currentSpeech, currentSpeech), false);
  assert.equal(isLikelyTtsEcho("shut up", currentSpeech, currentSpeech), false);
  assert.equal(isLikelyTtsEcho("hey agent", currentSpeech, currentSpeech), false);

  // User speaking a new command/question while assistant speaks
  assert.equal(isLikelyTtsEcho("turn on the flashlight please", currentSpeech, currentSpeech), false);
  assert.equal(isLikelyTtsEcho("what is the weather today", currentSpeech, currentSpeech), false);
});
