package expo.modules.voiceservice

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("SlidingWindowBuffer rolling audio buffer")
class SlidingWindowBufferTest {

    @Test
    fun `extractRecentWindow returns samples in chronological order`() {
        val buffer = SlidingWindowBuffer(capacity = 8)

        buffer.append(floatArrayOf(1f, 2f, 3f, 4f), 4)
        val out = FloatArray(4)

        val copied = buffer.extractRecentWindow(out, 4)

        assertEquals(4, copied)
        assertArrayEquals(floatArrayOf(1f, 2f, 3f, 4f), out)
    }

    @Test
    fun `wrapping past capacity keeps only the newest samples`() {
        val buffer = SlidingWindowBuffer(capacity = 4)

        buffer.append(floatArrayOf(1f, 2f, 3f, 4f), 4)
        buffer.append(floatArrayOf(5f, 6f), 2)

        val out = FloatArray(4)
        assertEquals(4, buffer.extractRecentWindow(out, 4))
        assertArrayEquals(floatArrayOf(3f, 4f, 5f, 6f), out)
    }

    @Test
    fun `window request larger than available data returns only available samples`() {
        val buffer = SlidingWindowBuffer(capacity = 16)
        buffer.append(floatArrayOf(7f, 8f), 2)

        val out = FloatArray(10)

        assertEquals(2, buffer.extractRecentWindow(out, 10))
        assertArrayEquals(floatArrayOf(7f, 8f, 0f, 0f, 0f, 0f, 0f, 0f, 0f, 0f), out)
    }

    @Test
    fun `destination capacity caps the copied sample count`() {
        val buffer = SlidingWindowBuffer(capacity = 8)
        buffer.append(floatArrayOf(1f, 2f, 3f, 4f), 4)

        val out = FloatArray(2)

        assertEquals(2, buffer.extractRecentWindow(out, 4))
        assertArrayEquals(floatArrayOf(3f, 4f), out)
    }

    @Test
    fun `extracting before any append returns zero samples`() {
        val buffer = SlidingWindowBuffer(capacity = 8)

        assertEquals(0, buffer.extractRecentWindow(FloatArray(4), 4))
        assertEquals(0L, buffer.getTotalSamplesWritten())
    }

    @Test
    fun `append clamps count to the source array size`() {
        val buffer = SlidingWindowBuffer(capacity = 8)

        buffer.append(floatArrayOf(1f, 2f), 10)

        assertEquals(2L, buffer.getTotalSamplesWritten())
    }

    @Test
    fun `clear resets write head and sample counter`() {
        val buffer = SlidingWindowBuffer(capacity = 4)
        buffer.append(floatArrayOf(1f, 2f, 3f), 3)

        buffer.clear()
        buffer.append(floatArrayOf(9f), 1)

        val out = FloatArray(4)
        assertEquals(1, buffer.extractRecentWindow(out, 4))
        assertEquals(9f, out[0])
        assertEquals(1L, buffer.getTotalSamplesWritten())
    }
}
