package expo.modules.voiceservice

import kotlin.math.abs
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Dedicated Audio Frontend preprocessing stage:
 * - DC Removal (single-pole high pass filter)
 * - Sample rate validation
 * - Continuous noise floor & acoustic profile estimation
 * - Linear pre-emphasis noise suppression preserving "Hey Agent" phonetics without distortion
 * - Safe Adaptive Gain Control (AGC) preventing runaway background amplification
 * - Level normalization with soft limiting knee
 */
class AudioFrontend(
    private val expectedSampleRate: Int = 16_000
) {
    data class AcousticFeatures(
        val rms: Float,
        val peak: Float,
        val noiseFloor: Float,
        val snrDb: Float,
        val noiseProfile: NoiseProfile,
        val energyLevel: EnergyLevel
    )

    // DC removal filter state (single pole IIR high-pass filter: y[n] = x[n] - x[n-1] + R * y[n-1])
    private var lastX = 0f
    private var lastY = 0f
    private val dcR = 0.995f

    // Acoustic environment tracking
    private var smoothedNoiseFloor = 0.008f
    private var agcGain = 1.0f

    // Linear pre-emphasis filter state
    private var prevPreEmphasisSample = 0f

    fun validateSampleRate(sampleRate: Int) {
        check(sampleRate == expectedSampleRate) {
            "AudioFrontend expected $expectedSampleRate Hz but received $sampleRate Hz"
        }
    }

    /**
     * Resets filter internal states (useful across session boundaries).
     */
    fun reset() {
        lastX = 0f
        lastY = 0f
        smoothedNoiseFloor = 0.008f
        agcGain = 1.0f
        prevPreEmphasisSample = 0f
    }

    /**
     * Executes the dedicated frontend pipeline in-place:
     * Short PCM -> DC removal -> Linear Pre-emphasis -> Safe AGC -> Conservative Normalization
     * Returns acoustic telemetry without retaining raw audio memory.
     */
    fun process(
        inputShorts: ShortArray,
        count: Int,
        outFloats: FloatArray,
        lowVoiceMode: Boolean = true
    ): AcousticFeatures {
        validateSampleRate(expectedSampleRate)
        val validCount = min(count, min(inputShorts.size, outFloats.size))
        if (validCount <= 0) {
            return AcousticFeatures(0f, 0f, smoothedNoiseFloor, 0f, NoiseProfile.NORMAL, EnergyLevel.NORMAL)
        }

        var sumSq = 0.0
        var maxPeak = 0f

        // 1. DC Removal and initial float conversion (-1.0f to 1.0f)
        for (i in 0 until validCount) {
            val raw = inputShorts[i] / 32768.0f
            // High-pass filter
            val clean = raw - lastX + (dcR * lastY)
            lastX = raw
            lastY = clean

            outFloats[i] = clean
            val absVal = abs(clean)
            if (absVal > maxPeak) maxPeak = absVal
            sumSq += clean * clean
        }

        val rms = sqrt(sumSq / validCount).toFloat()

        // 2. Continuous Noise Floor Tracking (minimum tracking with asymmetric decay)
        if (rms < smoothedNoiseFloor) {
            smoothedNoiseFloor = 0.85f * smoothedNoiseFloor + 0.15f * rms
        } else {
            smoothedNoiseFloor = 0.998f * smoothedNoiseFloor + 0.002f * rms
        }
        smoothedNoiseFloor = smoothedNoiseFloor.coerceIn(0.001f, 0.25f)

        // 3. SNR and Acoustic Profile Estimation
        val snrRatio = if (smoothedNoiseFloor > 0.0001f) rms / smoothedNoiseFloor else 1.0f
        val snrDb = (20f * log10(max(1.0f, snrRatio))).coerceIn(0f, 60f)

        val noiseProfile = when {
            smoothedNoiseFloor < 0.008f -> NoiseProfile.QUIET
            smoothedNoiseFloor < 0.025f -> NoiseProfile.NORMAL
            smoothedNoiseFloor < 0.065f -> NoiseProfile.NOISY
            else -> NoiseProfile.VERY_NOISY
        }

        // Energy classification for low-voice / whisper detection
        val energyLevel = when {
            rms < 0.012f -> EnergyLevel.VERY_LOW_ENERGY
            rms < 0.035f -> EnergyLevel.LOW_ENERGY
            else -> EnergyLevel.NORMAL
        }

        // 4. Linear pre-emphasis filter to attenuate low-frequency rumble (AC, fan, traffic)
        // y[n] = x[n] - preEmphasisCoeff * x[n-1]
        val preEmphasisCoeff = when (noiseProfile) {
            NoiseProfile.QUIET -> 0.0f
            NoiseProfile.NORMAL -> 0.12f
            NoiseProfile.NOISY -> 0.25f
            NoiseProfile.VERY_NOISY -> 0.35f
        }
        if (preEmphasisCoeff > 0.0f) {
            var prev = prevPreEmphasisSample
            for (i in 0 until validCount) {
                val current = outFloats[i]
                outFloats[i] = current - preEmphasisCoeff * prev
                prev = current
            }
            prevPreEmphasisSample = prev
        }

        // 5. Safe AGC & Adaptive Normalization
        val targetRms = 0.12f
        val maxAllowedGain = if (lowVoiceMode) {
            when (energyLevel) {
                EnergyLevel.VERY_LOW_ENERGY -> 3.2f
                EnergyLevel.LOW_ENERGY -> 2.2f
                EnergyLevel.NORMAL -> 1.4f
            }
        } else {
            1.6f
        }

        val desiredGain = if (rms > 0.002f) {
            (targetRms / max(rms, smoothedNoiseFloor * 1.5f)).coerceIn(0.8f, maxAllowedGain)
        } else {
            1.0f
        }

        // Smooth AGC gain transition
        agcGain = 0.90f * agcGain + 0.10f * desiredGain

        // Apply gain with soft-knee limiter to prevent hard digital clipping
        for (i in 0 until validCount) {
            val amplified = outFloats[i] * agcGain
            outFloats[i] = if (abs(amplified) > 0.85f) {
                val sign = if (amplified >= 0f) 1f else -1f
                val excess = abs(amplified) - 0.85f
                sign * (0.85f + 0.14f * (excess / (1.0f + excess)))
            } else {
                amplified
            }.coerceIn(-1.0f, 1.0f)
        }

        return AcousticFeatures(
            rms = rms,
            peak = maxPeak,
            noiseFloor = smoothedNoiseFloor,
            snrDb = snrDb,
            noiseProfile = noiseProfile,
            energyLevel = energyLevel
        )
    }
}
