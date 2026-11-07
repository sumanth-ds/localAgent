package com.localagent.voice.llm

import android.util.Log
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.collect
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Coordinates LLM prompt preparation, conversation history retention,
 * streaming token emission, and instant cancellation.
 */
class GenerationController(
    private val llmEngine: LocalLlmEngine,
    private val coroutineScope: CoroutineScope = CoroutineScope(Dispatchers.Default + SupervisorJob())
) {
    companion object {
        private const val TAG = "GenerationController"
        private const val MAX_HISTORY_MESSAGES = 10
    }

    interface GenerationListener {
        fun onTokenReceived(generationId: Long, token: String)
        fun onGenerationCompleted(generationId: Long, fullResponse: String)
        fun onGenerationCancelled(generationId: Long)
        fun onGenerationError(generationId: Long, error: String)
    }

    private val conversationHistory = CopyOnWriteArrayList<LocalLlmEngine.ChatMessage>()
    private var activeJob: Job? = null
    private val isCancelled = AtomicBoolean(false)

    fun addHistoryMessage(role: String, content: String) {
        conversationHistory.add(LocalLlmEngine.ChatMessage(role, content))
        while (conversationHistory.size > MAX_HISTORY_MESSAGES) {
            conversationHistory.removeAt(0)
        }
    }

    fun clearHistory() {
        conversationHistory.clear()
    }

    fun getHistory(): List<LocalLlmEngine.ChatMessage> = conversationHistory.toList()

    /**
     * Initiates streaming response generation for the user prompt.
     * Cancels any previously active generation first.
     */
    @Synchronized
    fun startGeneration(
        prompt: String,
        generationId: Long,
        listener: GenerationListener
    ): Job {
        cancelGeneration(reason = "Superseded by new request")

        isCancelled.set(false)
        addHistoryMessage("user", prompt)

        val fullResponse = StringBuilder()

        val job = coroutineScope.launch {
            try {
                Log.i(TAG, "Starting generation #$generationId for prompt: '$prompt'")
                llmEngine.generateStream(prompt, getHistory(), generationId).collect { token ->
                    if (isCancelled.get() || !isActive) {
                        Log.d(TAG, "Ignoring token for cancelled generation #$generationId")
                        return@collect
                    }
                    fullResponse.append(token)
                    listener.onTokenReceived(generationId, token)
                }

                if (!isCancelled.get() && isActive) {
                    val finalResponse = fullResponse.toString().trim()
                    addHistoryMessage("assistant", finalResponse)
                    listener.onGenerationCompleted(generationId, finalResponse)
                    Log.i(TAG, "Generation #$generationId completed successfully.")
                }
            } catch (ce: CancellationException) {
                Log.i(TAG, "Generation #$generationId cancelled via coroutine cancellation")
                listener.onGenerationCancelled(generationId)
            } catch (t: Throwable) {
                Log.e(TAG, "Error in generation #$generationId", t)
                listener.onGenerationError(generationId, t.message ?: "Generation failed")
            }
        }

        activeJob = job
        return job
    }

    /**
     * Immediately cancels the currently running generation.
     */
    @Synchronized
    fun cancelGeneration(generationId: Long? = null, reason: String = "User interruption") {
        if (activeJob?.isActive == true) {
            Log.i(TAG, "Cancelling active generation job: $reason")
            isCancelled.set(true)
            llmEngine.cancel(generationId)
            activeJob?.cancel()
            activeJob = null
        }
    }
}
