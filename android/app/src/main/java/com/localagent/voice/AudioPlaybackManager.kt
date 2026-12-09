package com.localagent.voice

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Process
import android.util.Log
import java.util.concurrent.BlockingQueue
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Native AudioPlaybackManager for streaming speech synthesis.
 *
 * Utilizes low-latency AudioTrack streaming with a phrase/chunk queue.
 * Guarantees immediate (< 200ms) barge-in cancellation via generation ID validation,
 * queue purging, and hardware buffer flushing.
 */
class AudioPlaybackManager(
    private val sampleRate: Int = VoiceSessionConfig.SAMPLE_RATE_HZ,
    private val onPlaybackStateListener: PlaybackStateListener? = null
) {
    companion object {
        private const val TAG = "AudioPlaybackManager"
    }

    interface PlaybackStateListener {
        fun onPlaybackStarted(generationId: Long)
        fun onPlaybackCompleted(generationId: Long)
        fun onPlaybackInterrupted(generationId: Long)
        fun onPlaybackError(generationId: Long, error: String)
    }

    data class AudioChunk(
        val generationId: Long,
        val pcmData: ByteArray,
        val isLastChunk: Boolean
    ) {
        override fun equals(other: Any?): Boolean {
            if (this === other) return true
            if (other !is AudioChunk) return false
            return generationId == other.generationId &&
                    isLastChunk == other.isLastChunk &&
                    pcmData.contentEquals(other.pcmData)
        }

        override fun hashCode(): Int {
            var result = generationId.hashCode()
            result = 31 * result + pcmData.contentHashCode()
            result = 31 * result + isLastChunk.hashCode()
            return result
        }
    }

    private var audioTrack: AudioTrack? = null
    private var playbackThread: Thread? = null

    private val chunkQueue: BlockingQueue<AudioChunk> = LinkedBlockingQueue()
    private val isRunning = AtomicBoolean(false)
    private val isPlaying = AtomicBoolean(false)
    private val currentActiveGenerationId = AtomicLong(0L)

    fun isCurrentlyPlaying(): Boolean = isPlaying.get()

    fun getActiveGenerationId(): Long = currentActiveGenerationId.get()

    /**
     * Initializes the streaming AudioTrack and background playback worker thread.
     */
    @Synchronized
    fun start(): Boolean {
        if (isRunning.get()) return true

        try {
            val minBufferSize = AudioTrack.getMinBufferSize(
                sampleRate,
                VoiceSessionConfig.CHANNEL_CONFIG_OUT,
                VoiceSessionConfig.AUDIO_FORMAT
            )

            if (minBufferSize <= 0) {
                Log.e(TAG, "Invalid AudioTrack buffer size from hardware: $minBufferSize")
                return false
            }

            val bufferSizeInBytes = maxOf(minBufferSize, VoiceSessionConfig.BYTES_PER_FRAME * 8)

            val attributes = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()

            val format = AudioFormat.Builder()
                .setEncoding(VoiceSessionConfig.AUDIO_FORMAT)
                .setSampleRate(sampleRate)
                .setChannelMask(VoiceSessionConfig.CHANNEL_CONFIG_OUT)
                .build()

            val track = AudioTrack(
                attributes,
                format,
                bufferSizeInBytes,
                AudioTrack.MODE_STREAM,
                AudioManager.AUDIO_SESSION_ID_GENERATE
            )

            if (track.state != AudioTrack.STATE_INITIALIZED) {
                Log.e(TAG, "AudioTrack failed to initialize. State: ${track.state}")
                track.release()
                return false
            }

            audioTrack = track
            track.play()
            isRunning.set(true)

            playbackThread = Thread({
                runPlaybackLoop()
            }, "VoiceAgent-AudioPlayback").apply {
                priority = Thread.MAX_PRIORITY
                start()
            }

            Log.i(TAG, "AudioPlaybackManager started successfully at ${sampleRate}Hz")
            return true
        } catch (e: Exception) {
            Log.e(TAG, "Error starting AudioPlaybackManager", e)
            releaseInternal()
            return false
        }
    }

    /**
     * Enqueues an audio PCM chunk for streaming playback.
     * Rejects chunks whose generation ID does not match the active generation.
     */
    fun enqueueChunk(chunk: AudioChunk): Boolean {
        val activeGen = currentActiveGenerationId.get()
        if (chunk.generationId != activeGen) {
            Log.w(TAG, "Dropped stale chunk: chunkGen=${chunk.generationId} activeGen=$activeGen")
            return false
        }

        if (!isRunning.get()) {
            Log.w(TAG, "Cannot enqueue chunk: playback manager is not running")
            return false
        }

        return chunkQueue.offer(chunk)
    }

    /**
     * Sets the active generation ID for the upcoming response.
     * Automatically invalidates previous chunks in the queue.
     */
    fun setActiveGenerationId(generationId: Long) {
        currentActiveGenerationId.set(generationId)
        // Discard any chunks in queue that belong to older generations
        purgeStaleChunks(generationId)
    }

    private fun purgeStaleChunks(activeGen: Long) {
        val iterator = chunkQueue.iterator()
        while (iterator.hasNext()) {
            val chunk = iterator.next()
            if (chunk.generationId < activeGen) {
                iterator.remove()
            }
        }
    }

    /**
     * Immediate cancellation of all ongoing audio output (< 200ms target).
     *
     * 1. Atomically clears the pending chunk queue.
     * 2. Flushes the AudioTrack FIFO buffer to cut off in-flight sound immediately.
     * 3. Fires playback interrupted callback.
     */
    @Synchronized
    fun stopImmediate(generationId: Long? = null) {
        val genToInterrupt = generationId ?: currentActiveGenerationId.get()
        Log.i(TAG, "Immediate audio playback cancellation requested for generation $genToInterrupt")

        chunkQueue.clear()

        try {
            val track = audioTrack
            if (track != null && track.state == AudioTrack.STATE_INITIALIZED) {
                track.pause()
                track.flush()
                track.play()
            }
        } catch (e: Exception) {
            Log.w(TAG, "Error flushing AudioTrack during immediate stop", e)
        }

        val wasPlaying = isPlaying.getAndSet(false)
        if (wasPlaying) {
            onPlaybackStateListener?.onPlaybackInterrupted(genToInterrupt)
        }
    }

    /**
     * Dedicated native playback thread.
     * Writes PCM chunks to AudioTrack in streaming mode.
     */
    private fun runPlaybackLoop() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)

        while (isRunning.get() && !Thread.currentThread().isInterrupted) {
            try {
                val chunk = chunkQueue.take()
                val activeGen = currentActiveGenerationId.get()

                // Verify generation ID before writing to audio hardware
                if (chunk.generationId != activeGen) {
                    Log.d(TAG, "Skipping stale audio chunk: chunkGen=${chunk.generationId} activeGen=$activeGen")
                    continue
                }

                val track = audioTrack ?: break

                if (!isPlaying.get()) {
                    isPlaying.set(true)
                    onPlaybackStateListener?.onPlaybackStarted(chunk.generationId)
                }

                var bytesWrittenTotal = 0
                val data = chunk.pcmData

                while (bytesWrittenTotal < data.size && isRunning.get() && chunk.generationId == currentActiveGenerationId.get()) {
                    val written = track.write(
                        data,
                        bytesWrittenTotal,
                        data.size - bytesWrittenTotal,
                        AudioTrack.WRITE_BLOCKING
                    )

                    if (written > 0) {
                        bytesWrittenTotal += written
                    } else if (written < 0) {
                        Log.e(TAG, "AudioTrack write error: $written")
                        onPlaybackStateListener?.onPlaybackError(chunk.generationId, "Write error: $written")
                        break
                    }
                }

                // If this is the last chunk of the current generation, report completion
                if (chunk.isLastChunk && chunk.generationId == currentActiveGenerationId.get()) {
                    isPlaying.set(false)
                    onPlaybackStateListener?.onPlaybackCompleted(chunk.generationId)
                }
            } catch (_: InterruptedException) {
                break
            } catch (t: Throwable) {
                Log.e(TAG, "Unexpected error in playback loop", t)
            }
        }
        isPlaying.set(false)
        Log.d(TAG, "Exited audio playback loop.")
    }

    /**
     * Stops playback thread and releases native AudioTrack resources.
     */
    @Synchronized
    fun stop() {
        if (!isRunning.get()) return
        Log.i(TAG, "Stopping AudioPlaybackManager...")
        isRunning.set(false)

        playbackThread?.interrupt()
        try {
            playbackThread?.join(500)
        } catch (_: InterruptedException) {}
        playbackThread = null

        releaseInternal()
    }

    private fun releaseInternal() {
        chunkQueue.clear()
        isPlaying.set(false)

        try {
            audioTrack?.pause()
            audioTrack?.flush()
            audioTrack?.stop()
            audioTrack?.release()
        } catch (e: Exception) {
            Log.w(TAG, "Error releasing AudioTrack", e)
        }
        audioTrack = null
    }
}
