package expo.modules.voiceservice.speech

import android.app.ActivityManager
import android.content.Context
import io.mockk.every
import io.mockk.mockk
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("SpeechEngineRegistry integration")
class SpeechEngineRegistryTest {

    private class FakeEngine(
        override val engineId: String,
        override val name: String,
        override val supportsOffline: Boolean = true,
        override val supportsStreaming: Boolean = false
    ) : SpeechRecognitionEngine {
        var released = false

        override fun initialize(config: SpeechRecognitionEngine.RecognitionConfig): Boolean = true

        override fun startListening(
            sessionId: String,
            onPartialResult: (String) -> Unit,
            onFinalResult: (SpeechRecognitionEngine.RecognitionResult) -> Unit,
            onError: (String) -> Unit
        ) = Unit

        override fun processAudioChunk(pcmChunk: ShortArray, length: Int) = Unit

        override fun stopListening() = Unit

        override fun release() {
            released = true
        }
    }

    private fun activityManager(totalMemBytes: Long): ActivityManager {
        val manager = mockk<ActivityManager>(relaxed = true)
        every { manager.getMemoryInfo(any()) } answers {
            firstArg<ActivityManager.MemoryInfo>().totalMem = totalMemBytes
        }
        return manager
    }

    private fun context(totalMemBytes: Long = 8L * 1024 * 1024 * 1024): Context {
        val ctx = mockk<Context>(relaxed = true)
        every { ctx.getSystemService(Context.ACTIVITY_SERVICE) } returns activityManager(totalMemBytes)
        return ctx
    }

    @Test
    fun `platform engine is registered and active by default`() {
        val registry = SpeechEngineRegistry(context())

        val active = registry.getEngine()

        assertNotNull(active)
        assertEquals(AndroidSpeechRecognizerEngine.ENGINE_ID, active?.engineId)
        assertEquals(AndroidSpeechRecognizerEngine.ENGINE_ID, registry.getEngine(null)?.engineId)
    }

    @Test
    fun `registered engines are exposed as capability maps`() {
        val registry = SpeechEngineRegistry(context())
        registry.registerEngine(FakeEngine("whisper_local", "Whisper.cpp", supportsStreaming = true))

        val engines = registry.getAvailableEngines().associateBy { it["engineId"] }

        assertEquals(2, engines.size)
        assertEquals(false, engines.getValue("whisper_local")["isActive"])
        assertEquals(true, engines.getValue("whisper_local")["supportsOffline"])
        assertEquals(true, engines.getValue("whisper_local")["supportsStreaming"])
        assertEquals("Whisper.cpp", engines.getValue("whisper_local")["name"])
    }

    @Test
    fun `getEngine returns null for unknown ids`() {
        val registry = SpeechEngineRegistry(context())

        assertNull(registry.getEngine("does-not-exist"))
    }

    @Test
    fun `low memory devices prefer the platform recognizer`() {
        val registry = SpeechEngineRegistry(context(totalMemBytes = 2L * 1024 * 1024 * 1024))
        registry.registerEngine(FakeEngine("heavy_local_model", "Heavy Local"))

        val selected = registry.selectOptimalEngine(preferOffline = true, language = "en-US")

        assertEquals(AndroidSpeechRecognizerEngine.ENGINE_ID, selected?.engineId)
    }

    @Test
    fun `high memory devices keep the active engine`() {
        val registry = SpeechEngineRegistry(context(totalMemBytes = 8L * 1024 * 1024 * 1024))

        val selected = registry.selectOptimalEngine(preferOffline = true, language = "en-US")

        assertEquals(AndroidSpeechRecognizerEngine.ENGINE_ID, selected?.engineId)
    }

    @Test
    fun `releaseAll releases every engine and clears the registry`() {
        val registry = SpeechEngineRegistry(context())
        val fake = FakeEngine("whisper_local", "Whisper.cpp")
        registry.registerEngine(fake)

        registry.releaseAll()

        assertTrue(fake.released)
        assertNull(registry.getEngine("whisper_local"))
        assertTrue(registry.getAvailableEngines().isEmpty())
    }

    @Test
    fun `engine releases that throw do not abort cleanup`() {
        val registry = SpeechEngineRegistry(context())
        val failing = object : SpeechRecognitionEngine by FakeEngine("broken", "Broken") {
            override fun release() {
                throw IllegalStateException("native crash")
            }
        }
        registry.registerEngine(failing)

        registry.releaseAll()

        assertTrue(registry.getAvailableEngines().isEmpty())
    }

    @Test
    fun `recognition config defaults target offline on-device use`() {
        val config = SpeechRecognitionEngine.RecognitionConfig()

        assertEquals("en-US", config.language)
        assertTrue(config.preferOffline)
        assertFalse(config.continuous)
        assertEquals(16_000, config.sampleRate)
    }
}
