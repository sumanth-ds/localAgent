package expo.modules.voiceservice

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin

@DisplayName("AudioFrontend preprocessing pipeline")
class AudioFrontendTest {

    private fun tone(size: Int, amplitude: Float = 0.3f, dcOffset: Float = 0f): ShortArray =
        ShortArray(size) { index ->
            val value = dcOffset + (amplitude * sin(2.0 * PI * 440.0 * index / 16_000.0)).toFloat()
            (value * 32_767f).toInt().coerceIn(-32_768, 32_767).toShort()
        }

    @Test
    fun `sample rate validation accepts the configured rate`() {
        AudioFrontend(expectedSampleRate = 16_000).validateSampleRate(16_000)
    }

    @Test
    fun `sample rate validation rejects unsupported rates`() {
        assertThrows(IllegalStateException::class.java) {
            AudioFrontend(expectedSampleRate = 16_000).validateSampleRate(8_000)
        }
    }

    @Test
    fun `empty frames return neutral features`() {
        val frontend = AudioFrontend()

        val features = frontend.process(ShortArray(0), 0, FloatArray(0))

        assertEquals(0f, features.rms)
        assertEquals(0f, features.peak)
        assertEquals(EnergyLevel.NORMAL, features.energyLevel)
    }

    @Test
    fun `silence is classified as quiet with a low noise floor`() {
        val frontend = AudioFrontend()
        val output = FloatArray(320)

        var features = frontend.process(ShortArray(320), 320, output)
        repeat(20) { features = frontend.process(ShortArray(320), 320, output) }

        assertEquals(NoiseProfile.QUIET, features.noiseProfile)
        assertTrue(features.noiseFloor <= 0.01f, "noiseFloor=${features.noiseFloor}")
        assertEquals(EnergyLevel.VERY_LOW_ENERGY, features.energyLevel)
    }

    @Test
    fun `loud speech like signal is normalised without clipping`() {
        val frontend = AudioFrontend()
        val frames = 30
        val input = tone(320, amplitude = 0.95f)
        val output = FloatArray(320)

        var features = frontend.process(input, 320, output)
        repeat(frames) { features = frontend.process(input, 320, output) }

        assertEquals(EnergyLevel.NORMAL, features.energyLevel)
        assertTrue(features.rms > 0f)
        assertTrue(output.all { abs(it) <= 1.0f }, "soft limiter must keep samples inside [-1, 1]")
    }

    @Test
    fun `snr is clamped to a sane range for very loud input`() {
        val frontend = AudioFrontend()
        val input = tone(320, amplitude = 0.99f)
        val output = FloatArray(320)

        val features = frontend.process(input, 320, output)

        assertTrue(features.snrDb in 0f..60f, "snrDb=${features.snrDb}")
    }

    @Test
    fun `reset restores the default noise tracking state`() {
        val frontend = AudioFrontend()
        val output = FloatArray(320)
        repeat(10) { frontend.process(tone(320, amplitude = 0.8f), 320, output) }

        frontend.reset()
        val features = frontend.process(ShortArray(320), 320, output)

        assertTrue(features.noiseFloor <= 0.009f, "noiseFloor=${features.noiseFloor}")
    }

    @Test
    fun `count is clamped to both input and output buffers`() {
        val frontend = AudioFrontend()
        val input = tone(320)
        val output = FloatArray(64)

        val features = frontend.process(input, 320, output)

        assertTrue(features.rms > 0f)
        assertTrue(output.all { abs(it) <= 1.0f })
    }
}
