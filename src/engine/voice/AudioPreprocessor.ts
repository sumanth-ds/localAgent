/**
 * PHASE 1: Advanced Audio Preprocessing Pipeline
 * Implements noise reduction, voice activity detection, and signal enhancement
 * for improved STT accuracy across various acoustic conditions.
 */

export interface AudioFeatures {
  energy: number;
  energyDb: number;
  zeroCrossingRate: number;
  spectralCentroid: number;
  isSpeech: boolean;
  confidence: number;
}

export interface PreprocessorConfig {
  sampleRate: number;
  noiseGateThresholdDb: number;
  preEmphasisAlpha: number;
  compressionRatio: number;
  compressionThreshold: number;
  vadEnergyThreshold: number;
  vadZcrMin: number;
  vadZcrMax: number;
}

/**
 * Adaptive VAD silence endpointing calculation (AUDIT-PERF-001):
 * For utterances longer than 2000ms where energy drops below noise floor,
 * finalize at 180ms to minimize conversational turn-around latency.
 */
export function calculateEffectiveSilenceEndpoint(
  totalSpeechDurationMs: number,
  rms: number,
  noiseFloor: number,
  configuredEndpointMs = 220
): number {
  if (totalSpeechDurationMs >= 2000 && rms < noiseFloor * 1.2) {
    return Math.min(configuredEndpointMs, 180);
  }
  return configuredEndpointMs;
}

export class AudioPreprocessor {
  private config: PreprocessorConfig;
  private noiseProfile: Float32Array | null = null;
  private learningNoiseProfile = false;
  private noiseSamples: Float32Array[] = [];

  constructor(config?: Partial<PreprocessorConfig>) {
    this.config = {
      sampleRate: 16000,
      noiseGateThresholdDb: -40,
      preEmphasisAlpha: 0.97,
      compressionRatio: 4,
      compressionThreshold: 0.3,
      vadEnergyThreshold: -35,
      vadZcrMin: 0.02,
      vadZcrMax: 0.25,
      ...config,
    };
  }

  /**
   * Main preprocessing pipeline - applies all enhancements in optimal order
   */
  process(samples: Float32Array): { processed: Float32Array; features: AudioFeatures } {
    // Step 1: Noise gate (remove low-level background)
    let processed = this.applyNoiseGate(samples);

    // Step 2: Dynamic range compression (normalize volume)
    processed = this.applyCompression(processed);

    // Step 3: Pre-emphasis filter (boost high frequencies for consonants)
    processed = this.applyPreEmphasis(processed);

    // Step 4: Extract features for VAD
    const features = this.extractFeatures(processed);

    return { processed, features };
  }

  /**
   * Noise Gate: Suppress audio below threshold
   * Removes keyboard typing, fan noise, AC hum
   */
  applyNoiseGate(samples: Float32Array): Float32Array {
    const threshold = Math.pow(10, this.config.noiseGateThresholdDb / 20);
    const output = new Float32Array(samples.length);

    for (let i = 0; i < samples.length; i++) {
      const amplitude = Math.abs(samples[i]);
      output[i] = amplitude > threshold ? samples[i] : 0;
    }

    return output;
  }

  /**
   * Pre-emphasis Filter: Boost high frequencies
   * Improves recognition of consonants (s, t, k, p) and word boundaries
   * Formula: y[n] = x[n] - α * x[n-1], where α ≈ 0.97
   */
  applyPreEmphasis(samples: Float32Array): Float32Array {
    const output = new Float32Array(samples.length);
    const alpha = this.config.preEmphasisAlpha;

    output[0] = samples[0];
    for (let i = 1; i < samples.length; i++) {
      output[i] = samples[i] - alpha * samples[i - 1];
    }

    return output;
  }

  /**
   * Dynamic Range Compression: Normalize loud/soft speakers
   * Brings all speakers to consistent volume level
   */
  applyCompression(samples: Float32Array): Float32Array {
    const output = new Float32Array(samples.length);
    const threshold = this.config.compressionThreshold;
    const ratio = this.config.compressionRatio;

    for (let i = 0; i < samples.length; i++) {
      const amplitude = Math.abs(samples[i]);

      if (amplitude > threshold) {
        // Compress signal above threshold
        const excess = amplitude - threshold;
        const compressed = threshold + excess / ratio;
        output[i] = (samples[i] / amplitude) * compressed;
      } else {
        output[i] = samples[i];
      }
    }

    return output;
  }

  /**
   * Voice Activity Detection (VAD)
   * Distinguishes speech from silence/noise using energy and zero-crossing rate
   */
  detectVoiceActivity(samples: Float32Array): { isSpeech: boolean; confidence: number } {
    const features = this.extractFeatures(samples);
    return {
      isSpeech: features.isSpeech,
      confidence: features.confidence,
    };
  }

  /**
   * Extract audio features for VAD and analysis
   */
  extractFeatures(samples: Float32Array): AudioFeatures {
    // 1. Energy calculation
    let energy = 0;
    for (let i = 0; i < samples.length; i++) {
      energy += samples[i] * samples[i];
    }
    energy /= samples.length;
    const energyDb = 10 * Math.log10(energy + 1e-10);

    // 2. Zero-crossing rate (speech has moderate ZCR, noise has high/low)
    let zeroCrossings = 0;
    for (let i = 1; i < samples.length; i++) {
      if ((samples[i] >= 0 && samples[i - 1] < 0) || (samples[i] < 0 && samples[i - 1] >= 0)) {
        zeroCrossings++;
      }
    }
    const zeroCrossingRate = zeroCrossings / samples.length;

    // 3. Spectral centroid (brightness indicator)
    const spectralCentroid = this.computeSpectralCentroid(samples);

    // 4. VAD decision
    const isSpeech =
      energyDb > this.config.vadEnergyThreshold &&
      zeroCrossingRate > this.config.vadZcrMin &&
      zeroCrossingRate < this.config.vadZcrMax;

    // 5. Confidence score (0-1)
    const energyConfidence = Math.min(
      1,
      Math.max(0, (energyDb - (this.config.vadEnergyThreshold - 5)) / 15)
    );
    const zcrConfidence =
      zeroCrossingRate > this.config.vadZcrMin && zeroCrossingRate < this.config.vadZcrMax
        ? 1.0
        : 0.5;
    const confidence = (energyConfidence + zcrConfidence) / 2;

    return {
      energy,
      energyDb,
      zeroCrossingRate,
      spectralCentroid,
      isSpeech,
      confidence,
    };
  }

  /**
   * Compute spectral centroid (brightness/frequency content indicator)
   */
  private computeSpectralCentroid(samples: Float32Array): number {
    // Simplified: use average absolute value weighted by position
    let numerator = 0;
    let denominator = 0;

    for (let i = 0; i < samples.length; i++) {
      const magnitude = Math.abs(samples[i]);
      numerator += i * magnitude;
      denominator += magnitude;
    }

    return denominator > 0 ? numerator / denominator : 0;
  }

  /**
   * Start learning noise profile from background audio
   * Call this during first 500ms of silence before user speaks
   */
  startNoiseProfileLearning(): void {
    this.learningNoiseProfile = true;
    this.noiseSamples = [];
  }

  /**
   * Add sample to noise profile learning
   */
  addNoiseProfileSample(samples: Float32Array): void {
    if (this.learningNoiseProfile && this.noiseSamples.length < 25) {
      this.noiseSamples.push(new Float32Array(samples));
    }
  }

  /**
   * Finalize noise profile and enable noise reduction
   */
  finalizeNoiseProfile(): void {
    if (this.noiseSamples.length > 0) {
      // Average noise samples to create profile
      const profileLength = this.noiseSamples[0].length;
      this.noiseProfile = new Float32Array(profileLength);

      for (let i = 0; i < profileLength; i++) {
        let sum = 0;
        for (const sample of this.noiseSamples) {
          sum += Math.abs(sample[i]);
        }
        this.noiseProfile[i] = sum / this.noiseSamples.length;
      }
    }

    this.learningNoiseProfile = false;
    this.noiseSamples = [];
  }

  /**
   * Apply spectral subtraction using learned noise profile
   */
  applyNoiseReduction(samples: Float32Array): Float32Array {
    if (!this.noiseProfile) {
      return samples;
    }

    const output = new Float32Array(samples.length);
    const minLength = Math.min(samples.length, this.noiseProfile.length);

    for (let i = 0; i < minLength; i++) {
      const signal = Math.abs(samples[i]);
      const noise = this.noiseProfile[i];
      const cleaned = Math.max(0, signal - noise * 1.5); // Over-subtract by 1.5x
      output[i] = (samples[i] / (signal + 1e-10)) * cleaned;
    }

    return output;
  }

  /**
   * Compute energy envelope for speech rate detection
   */
  computeEnergyEnvelope(samples: Float32Array, windowSizeMs: number = 20): Float32Array {
    const windowSize = Math.floor((windowSizeMs / 1000) * this.config.sampleRate);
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
   * Detect peaks in energy envelope (syllable detection)
   */
  detectPeaks(envelope: Float32Array, threshold: number): number[] {
    const peaks: number[] = [];
    const minDistance = 5; // Minimum frames between peaks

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
   * Update configuration
   */
  updateConfig(config: Partial<PreprocessorConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * Get current configuration
   */
  getConfig(): PreprocessorConfig {
    return { ...this.config };
  }
}
