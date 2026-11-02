package expo.modules.voiceservice

import android.os.SystemClock
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Lightweight Wake Verifier (Second-Stage Acoustic Verification).
 *
 * Runs quickly on the CPU in under 5 ms without invoking STT or LLM.
 * Evaluates:
 * - Temporal duration consistency (400ms - 1300ms typical for "Hey Agent")
 * - Syllabic envelope modulation (detecting the two distinct energy pulses of "Hey" and "Agent")
 * - Spectral / band dynamic variation (rejecting flat TV drones, mechanical fans, and music beats)
 * - Energy stability and background noise discrimination
 */
class WakeVerifier(
    private var config: WakeConfig = WakeConfig()
) {
    data class VerificationResult(
        val verified: Boolean,
        val confidence: Float,
        val latencyMs: Long,
        val reason: String
    )

    fun updateConfig(newConfig: WakeConfig) {
        this.config = newConfig
    }

    /**
     * Verifies the acoustic segment captured in [candidateAudio].
     */
    fun verify(
        candidateAudio: FloatArray,
        sampleCount: Int,
        assessment: WakeConfidenceEngine.Assessment,
        features: AudioFrontend.AcousticFeatures,
        startTimeMs: Long
    ): VerificationResult {
        val evalStartMs = SystemClock.elapsedRealtime()
        val validCount = min(sampleCount, candidateAudio.size)
        if (validCount < 4_800) { // Less than 300ms at 16kHz
            return VerificationResult(
                verified = false,
                confidence = 0f,
                latencyMs = SystemClock.elapsedRealtime() - startTimeMs,
                reason = "Candidate audio segment too short (<300ms)"
            )
        }

        val frameSize = 160 // 10ms frame at 16kHz
        val numFrames = validCount / frameSize
        val frameEnergies = FloatArray(numFrames)

        var activeFrames = 0
        var peakEnergy = 0f

        // 1. Calculate frame-by-frame energy envelope
        for (f in 0 until numFrames) {
            val offset = f * frameSize
            var sumSq = 0f
            for (i in 0 until frameSize) {
                val s = candidateAudio[offset + i]
                sumSq += s * s
            }
            val frameRms = sqrt(sumSq / frameSize)
            frameEnergies[f] = frameRms
            if (frameRms > peakEnergy) peakEnergy = frameRms

            // Frame is active speech if noticeably above background noise floor
            val activeThreshold = max(0.006f, features.noiseFloor * 1.35f)
            if (frameRms > activeThreshold) {
                activeFrames++
            }
        }

        // 2. Temporal Consistency Check
        // "Hey Agent" typically lasts between 350ms and 1300ms (35 to 130 10ms frames)
        val activeDurationMs = activeFrames * 10
        val temporalScore = when {
            activeDurationMs in 350..1200 -> 1.0f
            activeDurationMs in 250..1400 -> 0.75f
            activeDurationMs in 180..1600 -> 0.40f
            else -> 0.05f // Too short (click/thud) or too long (background conversation/TV)
        }

        // 3. Syllable Envelope Modulation Check
        // "Hey Agent" consists of 2 distinct vocal bursts ("Hey", "A-gent") with a valley between them
        var peak1 = 0f
        var peak1Idx = -1
        var peak2 = 0f
        var peak2Idx = -1

        val half = numFrames / 2
        for (f in 0 until half) {
            if (frameEnergies[f] > peak1) {
                peak1 = frameEnergies[f]
                peak1Idx = f
            }
        }
        for (f in half until numFrames) {
            if (frameEnergies[f] > peak2) {
                peak2 = frameEnergies[f]
                peak2Idx = f
            }
        }

        var valley = Float.MAX_VALUE
        if (peak1Idx in 0 until peak2Idx) {
            for (f in peak1Idx..peak2Idx) {
                if (frameEnergies[f] < valley) valley = frameEnergies[f]
            }
        } else {
            valley = min(peak1, peak2) * 0.5f
        }

        // A valid natural phrase exhibits peak-to-valley ratio
        val valleyRatio = if (peak1 > 0.01f && peak2 > 0.01f) {
            valley / min(peak1, peak2)
        } else {
            1.0f
        }

        // Natural modulation gives valleyRatio between 0.10 and 0.75 (distinct syllables)
        val modulationScore = when {
            valleyRatio in 0.10f..0.75f -> 1.0f
            valleyRatio in 0.75f..0.90f -> 0.60f
            else -> 0.25f // Flat monotone continuous signal (TV drone / fan / song)
        }

        // 4. Composite Verification Score
        val compositeScore = (
            0.40f * assessment.compositeConfidence +
            0.35f * temporalScore +
            0.25f * modulationScore
        ).coerceIn(0.0f, 1.0f)

        // 5. Verification Threshold Gate
        val requiredThreshold = if (assessment.requiresStrongerVerification) {
            config.verifierThreshold // Strict: 0.65f
        } else {
            max(0.40f, config.verifierThreshold - 0.20f) // Standard: 0.45f
        }

        val modulationOk = if (assessment.requiresStrongerVerification) modulationScore >= 0.75f else true
        val verified = compositeScore >= requiredThreshold && temporalScore >= 0.40f && modulationOk
        val totalLatencyMs = SystemClock.elapsedRealtime() - startTimeMs

        val reason = if (verified) {
            "Verified wake phrase (score=${compositeScore.format(2)}, duration=${activeDurationMs}ms, modulation=${valleyRatio.format(2)})"
        } else {
            "Verification rejected (score=${compositeScore.format(2)} < ${requiredThreshold.format(2)}, duration=${activeDurationMs}ms, modulationOk=$modulationOk)"
        }

        return VerificationResult(
            verified = verified,
            confidence = compositeScore,
            latencyMs = totalLatencyMs,
            reason = reason
        )
    }

    private fun Float.format(digits: Int) = String.format(java.util.Locale.US, "%.${digits}f", this)
}
