package com.localagent.dictation

import android.util.Log
import com.localagent.voice.VoiceSessionConfig
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/**
 * AudioChunkBuffer — thread-safe ring buffer accumulating 20ms PCM frames
 * and emitting inference-ready chunks to the dictation pipeline.
 *
 * Design:
 * - Write thread: audio capture thread calls [addFrame] at 20ms intervals.
 * - Read thread:  inference coroutine calls [drainChunk] when enough audio is available.
 * - Chunk size:   configurable (default 3 seconds = 48,000 samples at 16kHz).
 * - Overlap:      1-second trailing overlap to avoid cutting words at chunk boundaries.
 *   The overlap is prepended to the next chunk automatically.
 *
 * Memory:
 * - Maximum ring capacity is [MAX_CAPACITY_MS] milliseconds.
 *   Oldest frames are dropped if the reader falls too far behind.
 */
class AudioChunkBuffer(
    chunkDurationMs: Int = DEFAULT_CHUNK_DURATION_MS,
    overlapMs: Int = DEFAULT_OVERLAP_MS
) {
    companion object {
        private const val TAG = "AudioChunkBuffer"
        const val DEFAULT_CHUNK_DURATION_MS = 3_000      // 3 seconds per inference chunk
        const val DEFAULT_OVERLAP_MS = 1_000             // 1 second overlap between chunks
        private const val MAX_CAPACITY_MS = 30_000       // 30 seconds max ring buffer
        private const val BYTES_PER_SAMPLE = VoiceSessionConfig.BYTES_PER_SAMPLE
        private const val SAMPLE_RATE = VoiceSessionConfig.SAMPLE_RATE_HZ
    }

    private val chunkSizeBytes = msToBytes(chunkDurationMs)
    private val overlapSizeBytes = msToBytes(overlapMs)
    private val maxCapacityBytes = msToBytes(MAX_CAPACITY_MS)

    // Ring buffer backed by an ArrayDeque of frames for memory efficiency
    private val ring = ArrayDeque<ByteArray>()
    private var totalBytesInRing = 0

    // Trailing overlap saved from the last chunk
    private var overlapBytes: ByteArray = ByteArray(0)

    private val lock = ReentrantLock()
    private val dataAvailable = lock.newCondition()

    // ─── Write API (audio capture thread) ─────────────────────────────────────

    /**
     * Add a single 20ms PCM frame to the ring buffer.
     * Drops oldest frame if capacity would be exceeded.
     */
    fun addFrame(pcmBytes: ByteArray) {
        lock.withLock {
            // Enforce capacity: drop oldest frames
            while (totalBytesInRing + pcmBytes.size > maxCapacityBytes && ring.isNotEmpty()) {
                val dropped = ring.removeFirst()
                totalBytesInRing -= dropped.size
            }
            ring.addLast(pcmBytes.copyOf())
            totalBytesInRing += pcmBytes.size
            dataAvailable.signal()
        }
    }

    // ─── Read API (inference thread) ───────────────────────────────────────────

    /**
     * Returns true when enough audio has accumulated for one inference chunk.
     */
    fun hasChunkAvailable(): Boolean {
        lock.withLock {
            return totalBytesInRing >= chunkSizeBytes
        }
    }

    /**
     * Drains one inference chunk from the ring buffer.
     * The returned [FloatArray] is overlap + chunk content, converted to float PCM [-1f, 1f].
     *
     * Returns null if not enough audio is available.
     */
    fun drainChunk(): FloatArray? {
        lock.withLock {
            if (totalBytesInRing < chunkSizeBytes) return null

            // Collect exactly chunkSizeBytes from the ring
            val chunkBytes = ByteArray(chunkSizeBytes)
            var written = 0
            while (written < chunkSizeBytes && ring.isNotEmpty()) {
                val frame = ring.first()
                val needed = chunkSizeBytes - written
                if (frame.size <= needed) {
                    ring.removeFirst()
                    totalBytesInRing -= frame.size
                    frame.copyInto(chunkBytes, written)
                    written += frame.size
                } else {
                    // Partial frame: take only what we need, put the rest back
                    frame.copyInto(chunkBytes, written, 0, needed)
                    val remainder = frame.copyOfRange(needed, frame.size)
                    ring[0] = remainder
                    totalBytesInRing -= needed
                    written += needed
                }
            }

            // Build final audio = overlapBytes + chunkBytes
            val combined = overlapBytes + chunkBytes

            // Save trailing overlap for next chunk
            overlapBytes = if (overlapSizeBytes > 0 && chunkBytes.size >= overlapSizeBytes) {
                chunkBytes.copyOfRange(chunkBytes.size - overlapSizeBytes, chunkBytes.size)
            } else {
                ByteArray(0)
            }

            Log.d(TAG, "Drained chunk: ${combined.size} bytes (overlap=${overlapBytes.size})")
            return pcmBytesToFloat(combined)
        }
    }

    /**
     * Drain ALL remaining audio as a final chunk (called on recording stop).
     * Returns null if nothing remains.
     */
    fun drainFinal(): FloatArray? {
        lock.withLock {
            if (ring.isEmpty() && overlapBytes.isEmpty()) return null

            val remaining = ByteArray(totalBytesInRing)
            var written = 0
            while (ring.isNotEmpty()) {
                val frame = ring.removeFirst()
                frame.copyInto(remaining, written)
                written += frame.size
            }
            totalBytesInRing = 0

            val combined = overlapBytes + remaining.copyOf(written)
            overlapBytes = ByteArray(0)

            Log.d(TAG, "Drained final chunk: ${combined.size} bytes")
            return if (combined.isNotEmpty()) pcmBytesToFloat(combined) else null
        }
    }

    /**
     * Clear all buffered audio (e.g. on session cancel).
     */
    fun clear() {
        lock.withLock {
            ring.clear()
            totalBytesInRing = 0
            overlapBytes = ByteArray(0)
        }
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    private fun msToBytes(ms: Int): Int =
        (SAMPLE_RATE * ms / 1000) * BYTES_PER_SAMPLE

    private fun pcmBytesToFloat(pcmBytes: ByteArray): FloatArray {
        val shortBuf = ByteBuffer.wrap(pcmBytes).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        val floats = FloatArray(shortBuf.remaining())
        for (i in floats.indices) {
            floats[i] = shortBuf.get(i) / 32768.0f
        }
        return floats
    }
}
