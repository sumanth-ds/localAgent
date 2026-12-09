package com.localagent.voice.llm

import kotlinx.coroutines.flow.Flow

/**
 * Common contract for local on-device LLM inference engines.
 * Decouples the voice coordinator from specific model runtimes (LiteRT-LM, llama.rn, etc.).
 */
interface LocalLlmEngine {

    data class ChatMessage(
        val role: String, // "system", "user", "assistant"
        val content: String
    )

    val engineName: String
    val isLoaded: Boolean

    suspend fun initialize(modelPath: String, contextLength: Int = 2048): Boolean
    fun generateStream(
        prompt: String,
        history: List<ChatMessage> = emptyList(),
        generationId: Long
    ): Flow<String>

    fun cancel(generationId: Long? = null)
    fun unload()
}
