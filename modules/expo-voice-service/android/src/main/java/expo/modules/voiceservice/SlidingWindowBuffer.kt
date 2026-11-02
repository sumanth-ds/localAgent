package expo.modules.voiceservice

import kotlin.math.min

/**
 * Sliding Window Rolling Audio Buffer.
 *
 * Implements a circular ring buffer that prevents wake-word boundary loss.
 * Enables continuous overlapping inference windows for Sherpa-ONNX Zipformer2
 * without memory allocations or garbage collection in the audio processing loop.
 */
class SlidingWindowBuffer(
    val capacity: Int = 32_000 // 2.0 seconds at 16 kHz
) {
    private val buffer = FloatArray(capacity)
    private var writeHead = 0
    private var totalSamplesWritten = 0L

    /**
     * Appends freshly preprocessed float audio samples into the ring buffer.
     */
    @Synchronized
    fun append(samples: FloatArray, count: Int) {
        val validCount = min(count, samples.size)
        for (i in 0 until validCount) {
            buffer[writeHead] = samples[i]
            writeHead = (writeHead + 1) % capacity
        }
        totalSamplesWritten += validCount
    }

    /**
     * Reads the most recent [windowSize] samples in chronological order
     * into [outDestination] without modifying the ring buffer write head.
     * Returns the actual number of samples copied.
     */
    @Synchronized
    fun extractRecentWindow(outDestination: FloatArray, windowSize: Int): Int {
        val available = min(totalSamplesWritten.toInt(), capacity)
        val copyCount = min(windowSize, min(available, outDestination.size))
        if (copyCount <= 0) return 0

        // Calculate starting index in circular buffer
        var readIndex = (writeHead - copyCount + capacity) % capacity
        for (i in 0 until copyCount) {
            outDestination[i] = buffer[readIndex]
            readIndex = (readIndex + 1) % capacity
        }
        return copyCount
    }

    @Synchronized
    fun clear() {
        buffer.fill(0f)
        writeHead = 0
        totalSamplesWritten = 0L
    }

    fun getTotalSamplesWritten(): Long = totalSamplesWritten
}
