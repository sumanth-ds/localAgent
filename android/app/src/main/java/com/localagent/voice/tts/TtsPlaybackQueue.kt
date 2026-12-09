package com.localagent.voice.tts

import android.util.Log
import com.localagent.voice.AudioPlaybackManager
import kotlinx.coroutines.*
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Pipelined TTS synthesis and streaming playback queue.
 *
 * Bridges phrase segments from SentenceChunker to LocalTtsEngine and enqueues
 * resulting PCM audio directly into AudioPlaybackManager.
 *
 * Guarantees that any phrase synthesized after a barge-in interruption is immediately discarded.
 */
class TtsPlaybackQueue(
    private val ttsEngine: LocalTtsEngine,
    private val playbackManager: AudioPlaybackManager,
    private val coroutineScope: CoroutineScope = CoroutineScope(Dispatchers.Default + SupervisorJob())
) {
    companion object {
        private const val TAG = "TtsPlaybackQueue"
    }

    private val currentActiveGenerationId = AtomicLong(0L)
    private val isCancelled = AtomicBoolean(false)
    private var synthesisJob: Job? = null

    fun setActiveGenerationId(generationId: Long) {
        currentActiveGenerationId.set(generationId)
        isCancelled.set(false)
        playbackManager.setActiveGenerationId(generationId)
    }

    /**
     * Synthesizes and enqueues a phrase chunk for playback.
     */
    fun enqueuePhrase(phrase: String, generationId: Long, isLastPhrase: Boolean) {
        if (isCancelled.get() || generationId != currentActiveGenerationId.get()) {
            Log.d(TAG, "Ignoring phrase for stale/cancelled generation #$generationId: '$phrase'")
            return
        }

        coroutineScope.launch {
            try {
                val pcm = ttsEngine.synthesizePhrase(phrase, generationId)
                if (pcm == null || pcm.isEmpty()) {
                    Log.w(TAG, "Synthesizer returned null or empty PCM for phrase: '$phrase'")
                    return@launch
                }

                if (isCancelled.get() || generationId != currentActiveGenerationId.get()) {
                    Log.i(TAG, "Dropping synthesized audio: generation #$generationId was cancelled during synthesis")
                    return@launch
                }

                playbackManager.enqueueChunk(
                    AudioPlaybackManager.AudioChunk(
                        generationId = generationId,
                        pcmData = pcm,
                        isLastChunk = isLastPhrase
                    )
                )
            } catch (t: Throwable) {
                Log.e(TAG, "Error in TTS synthesis job", t)
            }
        }
    }

    /**
     * Instantly stops playback and discards any queued or currently synthesizing audio.
     */
    @Synchronized
    fun cancel(generationId: Long? = null) {
        val target = generationId ?: currentActiveGenerationId.get()
        Log.i(TAG, "Cancelling TTS playback queue for generation #$target")
        isCancelled.set(true)
        ttsEngine.stop()
        playbackManager.stopImmediate(target)
    }
}
