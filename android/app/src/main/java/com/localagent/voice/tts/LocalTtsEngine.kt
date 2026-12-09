package com.localagent.voice.tts

/**
 * Common contract for local text-to-speech synthesis engines.
 */
interface LocalTtsEngine {
    val engineName: String
    val isInitialized: Boolean

    fun initialize(modelDirectory: String?, language: String = "en-US"): Boolean
    fun synthesizePhrase(text: String, generationId: Long): ByteArray?
    fun stop()
    fun release()
}
