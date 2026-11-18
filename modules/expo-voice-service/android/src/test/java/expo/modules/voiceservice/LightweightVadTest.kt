package expo.modules.voiceservice

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test
import kotlin.math.PI
import kotlin.math.sin

@DisplayName("LightweightVad speech probability")
class LightweightVadTest {

    private fun speechLikeFrame(size: Int = 320, amplitude: Float = 0.2f, frequencyHz: Double = 300.0): FloatArray =
        FloatArray(size) { index ->
            (amplitude * sin(2.0 * PI * frequencyHz * index / 16_000.0)).toFloat()
        }

    @Test
    fun `frames shorter than 64 samples keep the previous probability`() {
        val vad = LightweightVad()

        val result = vad.computeSpeechProbability(FloatArray(32) { 0.5f }, 32, 0.01f, EnergyLevel.NORMAL)

        assertEquals(0.0f, result)
    }

    @Test
    fun `audible speech frame scores higher than silence`() {
        val vad = LightweightVad()

        val silence = vad.computeSpeechProbability(FloatArray(320), 320, 0.002f, EnergyLevel.VERY_LOW_ENERGY)
        vad.reset()
        val speech = vad.computeSpeechProbability(speechLikeFrame(), 320, 0.002f, EnergyLevel.NORMAL)

        assertTrue(speech > silence, "speech=$speech should exceed silence=$silence")
        assertTrue(speech > 0.3f)
        assertTrue(silence < 0.5f)
    }

    @Test
    fun `noise floor relative energy drives the score`() {
        val loud = LightweightVad().computeSpeechProbability(
            speechLikeFrame(), 320, noiseFloor = 0.001f, energyLevel = EnergyLevel.NORMAL
        )
        val quiet = LightweightVad().computeSpeechProbability(
            speechLikeFrame(), 320, noiseFloor = 0.5f, energyLevel = EnergyLevel.NORMAL
        )

        assertTrue(loud > quiet, "loud=$loud should exceed quiet=$quiet")
    }

    @Test
    fun `low voice mode raises probability for very quiet speech`() {
        val frame = speechLikeFrame(amplitude = 0.012f)

        val lowVoice = LightweightVad().computeSpeechProbability(
            frame, 320, noiseFloor = 0.02f, energyLevel = EnergyLevel.VERY_LOW_ENERGY, lowVoiceMode = true
        )
        val normalVoice = LightweightVad().computeSpeechProbability(
            frame, 320, noiseFloor = 0.02f, energyLevel = EnergyLevel.VERY_LOW_ENERGY, lowVoiceMode = false
        )

        assertTrue(lowVoice > normalVoice, "lowVoice=$lowVoice should exceed normalVoice=$normalVoice")
    }

    @Test
    fun `probability rises quickly and decays smoothly`() {
        val vad = LightweightVad()
        val speech = speechLikeFrame()

        val onset = vad.computeSpeechProbability(speech, 320, 0.001f, EnergyLevel.NORMAL)
        val steady = (0 until 20).fold(onset) { _, _ ->
            vad.computeSpeechProbability(speech, 320, 0.001f, EnergyLevel.NORMAL)
        }
        val tail = vad.computeSpeechProbability(FloatArray(320), 320, 0.001f, EnergyLevel.VERY_LOW_ENERGY)

        assertTrue(onset > 0.35f * steady, "onset=$onset should arm quickly toward steady=$steady")
        assertTrue(onset < steady, "first frame must still be rising toward the steady state")
        assertTrue(tail > 0f, "smoothed tail should not collapse instantly")
        assertTrue(tail < steady)
        assertTrue(tail >= onset * 0.8f, "one silent frame should not erase most of the confidence")
    }

    @Test
    fun `reset clears the smoothed probability`() {
        val vad = LightweightVad()
        vad.computeSpeechProbability(speechLikeFrame(), 320, 0.001f, EnergyLevel.NORMAL)

        vad.reset()

        assertEquals(0.0f, vad.computeSpeechProbability(FloatArray(16), 16, 0.001f, EnergyLevel.NORMAL))
    }
}
