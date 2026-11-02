package expo.modules.voiceservice

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Lightweight Voice Activity Detector (VAD).
 *
 * Provides a continuous speech probability P(speech) in [0.0, 1.0] without heavy ML.
 * Acts as a supporting acoustic signal for the Wake Confidence Engine,
 * intentionally preventing hard-gate false negatives on quiet or whispered speech.
 */
class LightweightVad(
    private val sampleRate: Int = 16_000
) {
    private var smoothedSpeechProb = 0.0f

    /**
     * Evaluates a frame of audio samples (-1.0f to 1.0f) and returns speech probability.
     */
    fun computeSpeechProbability(
        samples: FloatArray,
        count: Int,
        noiseFloor: Float,
        energyLevel: EnergyLevel,
        lowVoiceMode: Boolean = true
    ): Float {
        val validCount = min(count, samples.size)
        if (validCount < 64) return smoothedSpeechProb

        var energy = 0.0f
        var zeroCrossings = 0
        var speechBandEnergy = 0.0f

        // First-order simple band-pass proxy (difference filter)
        var prevSample = 0.0f

        for (i in 0 until validCount) {
            val s = samples[i]
            val absS = abs(s)
            energy += s * s

            if (i > 0 && ((samples[i] >= 0f && samples[i - 1] < 0f) || (samples[i] < 0f && samples[i - 1] >= 0f))) {
                zeroCrossings++
            }

            // Approximate speech band (300Hz - 3400Hz at 16kHz)
            val diff = s - prevSample
            speechBandEnergy += diff * diff
            prevSample = s
        }

        val frameRms = kotlin.math.sqrt(energy / validCount).toFloat()
        val speechBandRms = kotlin.math.sqrt(speechBandEnergy / validCount).toFloat()

        // 1. Energy Ratio relative to background noise floor
        val effectiveNoiseFloor = max(0.001f, noiseFloor)
        val snrRatio = frameRms / effectiveNoiseFloor
        val energyScore = when {
            snrRatio > 4.0f -> 1.0f
            snrRatio > 2.0f -> 0.75f
            snrRatio > 1.3f -> 0.50f
            snrRatio > 1.0f -> if (lowVoiceMode) 0.35f else 0.15f
            else -> if (lowVoiceMode && energyLevel == EnergyLevel.VERY_LOW_ENERGY) 0.25f else 0.05f
        }

        // 2. Zero Crossing Rate (ZCR) for speech acoustics (normalized to 16kHz frame)
        // Speech typical ZCR: ~15 to 70 crossings per 320 samples (20ms)
        val normalizedZcr = (zeroCrossings.toFloat() / validCount) * 320f
        val zcrScore = when {
            normalizedZcr in 10f..85f -> 1.0f
            normalizedZcr in 6f..110f -> 0.65f
            else -> 0.2f
        }

        // 3. Speech Band Ratio
        val bandRatio = if (frameRms > 0.001f) (speechBandRms / frameRms).coerceIn(0f, 2f) else 0.5f
        val bandScore = if (bandRatio in 0.35f..1.6f) 0.9f else 0.4f

        // Weighted speech probability
        val rawProb = (0.50f * energyScore + 0.30f * zcrScore + 0.20f * bandScore).coerceIn(0.0f, 1.0f)

        // Asymmetric temporal smoothing: fast onset (speech starts quick), smooth tail (speech decays)
        val alpha = if (rawProb > smoothedSpeechProb) 0.45f else 0.15f
        smoothedSpeechProb = alpha * rawProb + (1.0f - alpha) * smoothedSpeechProb

        return smoothedSpeechProb
    }

    fun reset() {
        smoothedSpeechProb = 0.0f
    }
}
