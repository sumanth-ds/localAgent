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

@DisplayName("WakeVerifier second stage acoustic verification")
class WakeVerifierTest {

    private var clockMs = 1_000L

    private fun assessment(stronger: Boolean = false) = WakeConfidenceEngine.Assessment(
        isCandidate = true,
        compositeConfidence = 0.9f,
        requiresStrongerVerification = stronger,
        noiseProfile = NoiseProfile.NORMAL,
        reason = "test"
    )

    private fun features() = AudioFrontend.AcousticFeatures(
        rms = 0.1f,
        peak = 0.2f,
        noiseFloor = 0.008f,
        snrDb = 20f,
        noiseProfile = NoiseProfile.NORMAL,
        energyLevel = EnergyLevel.NORMAL
    )

    /** Builds a two-syllable envelope: loud burst, quieter valley, loud burst. */
    private fun twoSyllablePhrase(samples: Int = 16_000, amplitude: Float = 0.2f, valley: Float = 0.05f): FloatArray {
        val frameSize = 160
        val frames = samples / frameSize
        return FloatArray(samples) { index ->
            val frame = index / frameSize
            when {
                frame < 30 -> amplitude
                frame < 45 -> valley
                frame < 75 -> amplitude
                else -> 0f
            }
        }.also {
            check(frames >= 75)
        }
    }

    private fun flatTone(samples: Int = 16_000, amplitude: Float = 0.2f) = FloatArray(samples) { amplitude }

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
    fun `candidate audio shorter than 300ms is rejected immediately`() {
        val result = WakeVerifier().verify(FloatArray(1_000), 1_000, assessment(), features(), clockMs)

        assertFalse(result.verified)
        assertEquals(0f, result.confidence)
        assertTrue(result.reason.contains("too short"))
    }

    @Test
    fun `two syllable phrase is verified`() {
        val audio = twoSyllablePhrase()

        val result = WakeVerifier().verify(audio, audio.size, assessment(), features(), clockMs)

        assertTrue(result.verified, result.reason)
        assertTrue(result.confidence >= 0.85f)
    }

    @Test
    fun `phrase remains verified when stronger verification is requested`() {
        val audio = twoSyllablePhrase()

        val result = WakeVerifier().verify(audio, audio.size, assessment(stronger = true), features(), clockMs)

        assertTrue(result.verified, result.reason)
    }

    @Test
    fun `flat continuous tone fails modulation for stronger verification`() {
        val audio = flatTone()

        val result = WakeVerifier().verify(audio, audio.size, assessment(stronger = true), features(), clockMs)

        assertFalse(result.verified)
        assertTrue(result.reason.contains("modulationOk=false"), result.reason)
    }

    @Test
    fun `silence fails the temporal consistency gate`() {
        val audio = FloatArray(16_000)

        val result = WakeVerifier().verify(audio, audio.size, assessment(stronger = true), features(), clockMs)

        assertFalse(result.verified)
        assertTrue(result.reason.contains("duration=0ms"), result.reason)
    }

    @Test
    fun `sample count is capped by the audio array length`() {
        val audio = twoSyllablePhrase()

        val result = WakeVerifier().verify(audio, audio.size * 4, assessment(), features(), clockMs)

        assertTrue(result.verified, result.reason)
    }

    @Test
    fun `latency is measured from the supplied start time`() {
        clockMs = 1_234L
        val audio = twoSyllablePhrase()

        val result = WakeVerifier().verify(audio, audio.size, assessment(), features(), startTimeMs = 1_000L)

        assertEquals(234L, result.latencyMs)
    }

    @Test
    fun `config updates change the verification threshold`() {
        val verifier = WakeVerifier(WakeConfig(verifierThreshold = 1.01f))
        verifier.updateConfig(WakeConfig(verifierThreshold = 0.65f))
        val audio = twoSyllablePhrase()

        val result = verifier.verify(audio, audio.size, assessment(stronger = true), features(), clockMs)

        assertTrue(result.verified, result.reason)
    }
}
