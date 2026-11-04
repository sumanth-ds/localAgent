/**
 * PHASE 4: Speed-Adaptive Speech Recognition
 * Handles fast, slow, and variable-rate speech
 * Adjusts STT parameters and optionally normalizes audio speed
 */

export interface SpeechRateAnalysis {
  wpm: number; // words per minute
  syllablesPerSecond: number;
  classification: 'very-slow' | 'slow' | 'normal' | 'fast' | 'very-fast';
  confidence: number;
}

export interface STTSpeedConfig {
  endpointSilenceMs: number;
  maxAlternatives: number;
  boostShortWords: boolean;
  boostLongWords: boolean;
  enableSpeedNormalization: boolean;
  beamSearchWidth: number;
}

export class SpeedAdaptiveSTT {
  private sampleRate: number;
  private recentSpeechRates: number[] = [];
  private avgSpeechRate: number = 150; // running average

  constructor(sampleRate: number = 16000) {
    this.sampleRate = sampleRate;
  }

  /**
   * Detect speech rate (words per minute) from audio chunk
   */
  detectSpeechRate(audioChunk: Float32Array): SpeechRateAnalysis {
    // Compute energy envelope to detect syllables
    const envelope = this.computeEnergyEnvelope(audioChunk);

    // Detect peaks (approximate syllables)
    const peaks = this.detectPeaks(envelope, 0.25);

    // Calculate syllables per second
    const durationSec = audioChunk.length / this.sampleRate;
    const syllablesPerSec = peaks.length / Math.max(durationSec, 0.1);

    // Rough estimation: 1.5 syllables per word (English average)
    const wpm = (syllablesPerSec * 60) / 1.5;

    // Update running average
    this.recentSpeechRates.push(wpm);
    if (this.recentSpeechRates.length > 10) {
      this.recentSpeechRates.shift();
    }
    this.avgSpeechRate =
      this.recentSpeechRates.reduce((a, b) => a + b, 0) / this.recentSpeechRates.length;

    // Classify speed
    let classification: SpeechRateAnalysis['classification'];
    if (wpm < 80) {
      classification = 'very-slow';
    } else if (wpm < 120) {
      classification = 'slow';
    } else if (wpm < 180) {
      classification = 'normal';
    } else if (wpm < 220) {
      classification = 'fast';
    } else {
      classification = 'very-fast';
    }

    // Confidence based on peak clarity
    const confidence = Math.min(1, peaks.length / Math.max(durationSec * 3, 1));

    return {
      wpm: Math.round(wpm),
      syllablesPerSecond: syllablesPerSec,
      classification,
      confidence,
    };
  }

  /**
   * Adjust STT parameters based on detected speech speed
   */
  adaptToSpeed(wpm: number): STTSpeedConfig {
    if (wpm > 200) {
      // VERY FAST SPEECH (auctioneer, excited, rushed)
      return {
        endpointSilenceMs: 250, // Very short pause = end
        maxAlternatives: 5, // More beam candidates
        boostShortWords: true, // "I'll", "won't", "can't"
        boostLongWords: false,
        enableSpeedNormalization: true, // Slow down audio
        beamSearchWidth: 10, // Wider search
      };
    } else if (wpm > 180) {
      // FAST SPEECH (energetic, native speaker)
      return {
        endpointSilenceMs: 350,
        maxAlternatives: 4,
        boostShortWords: true,
        boostLongWords: false,
        enableSpeedNormalization: false,
        beamSearchWidth: 8,
      };
    } else if (wpm < 100) {
      // SLOW SPEECH (elderly, non-native, careful enunciation)
      return {
        endpointSilenceMs: 1200, // Longer pause tolerance
        maxAlternatives: 3,
        boostShortWords: false,
        boostLongWords: true, // Full word articulation
        enableSpeedNormalization: true, // Speed up audio
        beamSearchWidth: 6,
      };
    } else if (wpm < 120) {
      // MODERATELY SLOW
      return {
        endpointSilenceMs: 900,
        maxAlternatives: 3,
        boostShortWords: false,
        boostLongWords: true,
        enableSpeedNormalization: false,
        beamSearchWidth: 6,
      };
    } else {
      // NORMAL SPEECH (120-180 WPM)
      return {
        endpointSilenceMs: 600,
        maxAlternatives: 3,
        boostShortWords: false,
        boostLongWords: false,
        enableSpeedNormalization: false,
        beamSearchWidth: 6,
      };
    }
  }

  /**
   * Time-stretch audio to normalize speech rate
   * Uses simplified WSOLA (Waveform Similarity Overlap-Add) algorithm
   * Preserves pitch while changing speed
   */
  normalizeSpeed(samples: Float32Array, currentWpm: number, targetWpm: number = 150): Float32Array {
    const stretchFactor = currentWpm / targetWpm;

    // Skip normalization if close enough to target
    if (Math.abs(stretchFactor - 1.0) < 0.15) {
      return samples;
    }

    // Clamp stretch factor to reasonable range
    const clampedFactor = Math.max(0.7, Math.min(1.5, stretchFactor));

    return this.timeStretchWSALA(samples, clampedFactor);
  }

  /**
   * WSOLA (Waveform Similarity Overlap-Add) time stretching
   * Simplified implementation for real-time processing
   */
  private timeStretchWSALA(input: Float32Array, factor: number): Float32Array {
    if (factor === 1.0) return input;

    const outputLength = Math.floor(input.length / factor);
    const output = new Float32Array(outputLength);

    const windowSize = 512; // ~32ms at 16kHz
    const hopAnalysis = windowSize / 2;
    const hopSynthesis = Math.floor(hopAnalysis * factor);

    let inputPos = 0;
    let outputPos = 0;

    while (outputPos + windowSize < outputLength && inputPos + windowSize < input.length) {
      // Copy window with overlap-add
      for (let i = 0; i < windowSize; i++) {
        if (inputPos + i < input.length && outputPos + i < outputLength) {
          // Apply Hann window for smooth transitions
          const window = 0.5 * (1 - Math.cos((2 * Math.PI * i) / windowSize));
          output[outputPos + i] += input[inputPos + i] * window;
        }
      }

      inputPos += hopAnalysis;
      outputPos += hopSynthesis;
    }

    return output;
  }

  /**
   * Compute energy envelope for syllable detection
   */
  private computeEnergyEnvelope(samples: Float32Array, windowMs: number = 20): Float32Array {
    const windowSize = Math.floor((windowMs / 1000) * this.sampleRate);
    const hopSize = Math.floor(windowSize / 2);
    const numFrames = Math.floor((samples.length - windowSize) / hopSize) + 1;
    const envelope = new Float32Array(numFrames);

    for (let i = 0; i < numFrames; i++) {
      const start = i * hopSize;
      const end = Math.min(start + windowSize, samples.length);
      let energy = 0;

      for (let j = start; j < end; j++) {
        energy += samples[j] * samples[j];
      }

      envelope[i] = Math.sqrt(energy / (end - start));
    }

    return envelope;
  }

  /**
   * Detect peaks in energy envelope (syllables)
   */
  private detectPeaks(envelope: Float32Array, relativeThreshold: number): number[] {
    const peaks: number[] = [];

    // Find maximum value for relative threshold
    let maxVal = 0;
    for (let i = 0; i < envelope.length; i++) {
      if (envelope[i] > maxVal) maxVal = envelope[i];
    }

    const threshold = maxVal * relativeThreshold;
    const minDistance = 3; // Minimum frames between peaks (~60ms at 20ms windows)

    for (let i = 1; i < envelope.length - 1; i++) {
      const isLocalMax = envelope[i] > envelope[i - 1] && envelope[i] > envelope[i + 1];
      const aboveThreshold = envelope[i] > threshold;

      if (isLocalMax && aboveThreshold) {
        // Check minimum distance from last peak
        if (peaks.length === 0 || i - peaks[peaks.length - 1] >= minDistance) {
          peaks.push(i);
        }
      }
    }

    return peaks;
  }

  /**
   * Get average speech rate
   */
  getAverageSpeechRate(): number {
    return Math.round(this.avgSpeechRate);
  }

  /**
   * Reset speech rate tracking
   */
  reset(): void {
    this.recentSpeechRates = [];
    this.avgSpeechRate = 150;
  }
}
