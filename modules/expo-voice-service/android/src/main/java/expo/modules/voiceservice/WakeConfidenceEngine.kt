package expo.modules.voiceservice

import android.os.SystemClock
import kotlin.math.max
import kotlin.math.min

/**
 * Wake Confidence Engine.
 *
 * Implements multi-signal confidence calculation and noise-adaptive thresholding:
 * - KWS score
 * - Lightweight VAD speech probability
 * - Speech RMS energy vs background noise floor (SNR)
 * - Acoustic environment profile (QUIET, NORMAL, NOISY, VERY_NOISY)
 * - Multi-window temporal consistency & agreement
 * - Cooldown & debounce guards
 */
class WakeConfidenceEngine(
    private var config: WakeConfig = WakeConfig()
) {
    data class Assessment(
        val isCandidate: Boolean,
        val compositeConfidence: Float,
        val requiresStrongerVerification: Boolean,
        val noiseProfile: NoiseProfile,
        val reason: String
    )

    private var consecutiveHits = 0
    private var lastCandidateTimeMs = 0L
    private var lastWakeTimeMs = 0L
    private val scoreHistory = FloatArray(6)
    private var historyIndex = 0

    fun updateConfig(newConfig: WakeConfig) {
        this.config = newConfig
    }

    fun markWakeOccurred() {
        lastWakeTimeMs = SystemClock.elapsedRealtime()
        consecutiveHits = 0
        scoreHistory.fill(0f)
    }

    fun reset() {
        consecutiveHits = 0
        lastCandidateTimeMs = 0L
        scoreHistory.fill(0f)
    }

    /**
     * Evaluates multiple acoustic signals to determine whether an utterance is a
     * verified wake candidate.
     */
    fun evaluate(
        kwsRawScore: Float,
        keywordDetected: Boolean,
        vadProb: Float,
        features: AudioFrontend.AcousticFeatures
    ): Assessment {
        val now = SystemClock.elapsedRealtime()

        // 1. Post-wake Cooldown Protection
        if (now - lastWakeTimeMs < config.cooldownMs) {
            return Assessment(
                isCandidate = false,
                compositeConfidence = 0.0f,
                requiresStrongerVerification = false,
                noiseProfile = features.noiseProfile,
                reason = "In post-wake cooldown (${now - lastWakeTimeMs}ms < ${config.cooldownMs}ms)"
            )
        }

        // Record score in rolling history
        scoreHistory[historyIndex] = kwsRawScore
        historyIndex = (historyIndex + 1) % scoreHistory.size

        // Calculate multi-window average
        var sumHistory = 0f
        for (s in scoreHistory) sumHistory += s
        val avgHistory = sumHistory / scoreHistory.size

        // 2. Adaptive Candidate Thresholding based on Noise Profile & Low-Voice Mode
        val baseThreshold = config.kwsThreshold
        val profileMultiplier = when (features.noiseProfile) {
            NoiseProfile.QUIET -> 1.0f
            NoiseProfile.NORMAL -> 1.15f
            NoiseProfile.NOISY -> 1.60f
            NoiseProfile.VERY_NOISY -> 2.30f
        }

        var effectiveThreshold = baseThreshold * profileMultiplier
        var isLowEnergySpeech = false

        // Low-Voice / Whisper adaptation:
        // If energy is low and environment is not severe noise, permit lower candidate KWS threshold,
        // but require strict secondary verification!
        if (config.lowVoiceMode &&
            (features.energyLevel == EnergyLevel.VERY_LOW_ENERGY || features.energyLevel == EnergyLevel.LOW_ENERGY) &&
            features.noiseProfile != NoiseProfile.VERY_NOISY) {
            isLowEnergySpeech = true
            effectiveThreshold *= 0.82f
        }

        // 3. Multi-Signal Composite Confidence Calculation
        // Do not reject solely because VAD is low if KWS is strong (whisper/soft voice protection)
        val normalizedKws = (kwsRawScore / max(0.01f, effectiveThreshold)).coerceIn(0.0f, 1.0f)
        val snrScore = (features.snrDb / 30.0f).coerceIn(0.0f, 1.0f)

        val compositeConfidence = (
            0.50f * normalizedKws +
            0.20f * vadProb +
            0.15f * snrScore +
            0.15f * (avgHistory / max(0.01f, effectiveThreshold)).coerceIn(0.0f, 1.0f)
        ).coerceIn(0.0f, 1.0f)

        // 4. Candidate Qualification
        val kwsMatched = keywordDetected || kwsRawScore >= effectiveThreshold
        val candidateTimeoutExpired = (now - lastCandidateTimeMs) > config.candidateTimeoutMs

        if (candidateTimeoutExpired) {
            consecutiveHits = 0
        }

        if (kwsMatched) {
            consecutiveHits++
            lastCandidateTimeMs = now
        } else {
            if (consecutiveHits > 0 && (now - lastCandidateTimeMs) > 300) {
                consecutiveHits = max(0, consecutiveHits - 1)
            }
        }

        // Borderline criteria
        val isHighConfidence = compositeConfidence >= 0.75f && consecutiveHits >= 1
        val isBorderline = (compositeConfidence in 0.40f..0.74f && kwsMatched) || (isLowEnergySpeech && kwsMatched)

        val requiresStrongerVerification = !isHighConfidence ||
            features.noiseProfile == NoiseProfile.NOISY ||
            features.noiseProfile == NoiseProfile.VERY_NOISY ||
            isLowEnergySpeech

        val isCandidate = isHighConfidence || isBorderline

        val reason = when {
            !isCandidate -> "Score below adaptive threshold (${kwsRawScore.format(4)} < ${effectiveThreshold.format(4)})"
            isHighConfidence -> "High confidence candidate (score=${kwsRawScore.format(4)}, conf=${compositeConfidence.format(2)})"
            else -> "Borderline candidate requiring secondary verification (conf=${compositeConfidence.format(2)})"
        }

        return Assessment(
            isCandidate = isCandidate,
            compositeConfidence = compositeConfidence,
            requiresStrongerVerification = requiresStrongerVerification,
            noiseProfile = features.noiseProfile,
            reason = reason
        )
    }

    private fun Float.format(digits: Int) = String.format(java.util.Locale.US, "%.${digits}f", this)
}
