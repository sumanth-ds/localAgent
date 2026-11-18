package expo.modules.voiceservice

import android.os.SystemClock
import io.mockk.every
import io.mockk.mockkStatic
import io.mockk.unmockkAll
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("WakeConfidenceEngine adaptive candidate scoring")
class WakeConfidenceEngineTest {

    private var clockMs = 10_000L

    private fun features(
        profile: NoiseProfile = NoiseProfile.NORMAL,
        energy: EnergyLevel = EnergyLevel.NORMAL,
        snrDb: Float = 20f
    ) = AudioFrontend.AcousticFeatures(
        rms = 0.05f,
        peak = 0.12f,
        noiseFloor = 0.008f,
        snrDb = snrDb,
        noiseProfile = profile,
        energyLevel = energy
    )

    @BeforeEach
    fun setUp() {
        mockkStatic(SystemClock::class)
        every { SystemClock.elapsedRealtime() } answers { clockMs }
    }

    @AfterEach
    fun tearDown() {
        unmockkAll()
    }

    @Test
    fun `strong keyword hit is a high confidence candidate`() {
        val engine = WakeConfidenceEngine()

        val assessment = engine.evaluate(
            kwsRawScore = 1.0f,
            keywordDetected = true,
            vadProb = 0.9f,
            features = features()
        )

        assertTrue(assessment.isCandidate)
        assertFalse(assessment.requiresStrongerVerification)
        assertTrue(assessment.compositeConfidence >= 0.75f)
        assertTrue(assessment.reason.contains("High confidence"))
    }

    @Test
    fun `weak score without keyword is not a candidate`() {
        val engine = WakeConfidenceEngine()

        val assessment = engine.evaluate(0.05f, keywordDetected = false, vadProb = 0.1f, features = features())

        assertFalse(assessment.isCandidate)
        assertTrue(assessment.reason.contains("below adaptive threshold"))
    }

    @Test
    fun `keyword detection promotes a borderline frame to candidate`() {
        val withKeyword = WakeConfidenceEngine()
            .evaluate(0.15f, keywordDetected = true, vadProb = 0.9f, features = features())
        val withoutKeyword = WakeConfidenceEngine()
            .evaluate(0.15f, keywordDetected = false, vadProb = 0.9f, features = features())

        assertTrue(withKeyword.isCandidate, "keywordDetected should promote a borderline frame")
        assertFalse(withoutKeyword.isCandidate, "the same score below threshold should not qualify without a keyword")
    }

    @Test
    fun `post wake cooldown suppresses re-activation`() {
        val engine = WakeConfidenceEngine()

        engine.markWakeOccurred()
        clockMs += 500

        val assessment = engine.evaluate(1.0f, keywordDetected = true, vadProb = 0.9f, features = features())

        assertFalse(assessment.isCandidate)
        assertEquals(0f, assessment.compositeConfidence)
        assertTrue(assessment.reason.contains("cooldown"))
    }

    @Test
    fun `candidate is accepted again after the cooldown expires`() {
        val engine = WakeConfidenceEngine()
        engine.markWakeOccurred()

        clockMs += 2_001

        val assessment = engine.evaluate(1.0f, keywordDetected = true, vadProb = 0.9f, features = features())

        assertTrue(assessment.isCandidate)
    }

    @Test
    fun `noisy environments raise the adaptive threshold`() {
        val score = 0.30f

        val normal = WakeConfidenceEngine().evaluate(score, false, 0.5f, features(NoiseProfile.NORMAL))
        val noisy = WakeConfidenceEngine().evaluate(score, false, 0.5f, features(NoiseProfile.NOISY))

        assertTrue(normal.isCandidate, "score 0.30 should pass the NORMAL threshold")
        assertFalse(noisy.isCandidate, "score 0.30 should fail the NOISY threshold")
        assertTrue(noisy.requiresStrongerVerification)
    }

    @Test
    fun `very noisy profile always requires stronger verification`() {
        val assessment = WakeConfidenceEngine().evaluate(
            1.0f, keywordDetected = true, vadProb = 0.9f,
            features(NoiseProfile.VERY_NOISY)
        )

        assertTrue(assessment.isCandidate)
        assertTrue(assessment.requiresStrongerVerification)
    }

    @Test
    fun `low voice mode lowers the candidate threshold for quiet speech`() {
        val quietFeatures = features(energy = EnergyLevel.VERY_LOW_ENERGY)
        val score = 0.25f

        val lowVoice = WakeConfidenceEngine(WakeConfig(lowVoiceMode = true))
            .evaluate(score, keywordDetected = false, vadProb = 0.4f, features = quietFeatures)
        val standard = WakeConfidenceEngine(WakeConfig(lowVoiceMode = false))
            .evaluate(score, keywordDetected = false, vadProb = 0.4f, features = quietFeatures)

        assertTrue(lowVoice.isCandidate)
        assertFalse(standard.isCandidate)
        assertTrue(lowVoice.requiresStrongerVerification)
    }

    @Test
    fun `repeated hits raise the rolling average contribution`() {
        val engine = WakeConfidenceEngine()

        val first = engine.evaluate(1.0f, true, 0.9f, features())
        engine.evaluate(1.0f, true, 0.9f, features())
        engine.evaluate(1.0f, true, 0.9f, features())
        val fourth = engine.evaluate(1.0f, true, 0.9f, features())

        assertTrue(
            fourth.compositeConfidence >= first.compositeConfidence,
            "first=${first.compositeConfidence} fourth=${fourth.compositeConfidence}"
        )
    }

    @Test
    fun `updateConfig replaces thresholds at runtime`() {
        val engine = WakeConfidenceEngine(WakeConfig(kwsThreshold = 0.01f))
        engine.updateConfig(WakeConfig(kwsThreshold = 0.95f))

        val assessment = engine.evaluate(0.3f, keywordDetected = false, vadProb = 0.0f, features = features())

        assertFalse(assessment.isCandidate)
    }

    @Test
    fun `reset clears accumulated consecutive hits`() {
        val engine = WakeConfidenceEngine()
        engine.evaluate(1.0f, true, 0.9f, features())
        engine.reset()

        val assessment = engine.evaluate(0.05f, false, 0f, features())

        assertFalse(assessment.isCandidate)
    }
}
