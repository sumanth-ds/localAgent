package expo.modules.localai

import android.app.ActivityManager
import android.content.Context
import expo.modules.localai.profiler.MemoryDetector
import io.mockk.every
import io.mockk.mockk
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class MemoryDetectorTest {
    @Test
    fun `detect returns null fields safely when ActivityManager is unavailable`() {
        val context = mockk<Context>()
        every { context.getSystemService(Context.ACTIVITY_SERVICE) } returns null

        val result = MemoryDetector.detect(context)
        assertNull(result.totalMemoryBytes)
        assertNull(result.availableMemoryBytes)
        assertEquals(false, result.lowMemoryDevice)
    }

    @Test
    fun `detect populates memory values from ActivityManager`() {
        val context = mockk<Context>()
        val am = mockk<ActivityManager>()
        every { context.getSystemService(Context.ACTIVITY_SERVICE) } returns am
        every { am.isLowRamDevice } returns true
        every { am.getMemoryInfo(any()) } answers {
            val info = firstArg<ActivityManager.MemoryInfo>()
            info.totalMem = 4L * 1024 * 1024 * 1024
            info.availMem = 1500L * 1024 * 1024
            info.lowMemory = false
            info.threshold = 256L * 1024 * 1024
        }

        val result = MemoryDetector.detect(context)
        assertEquals(4L * 1024 * 1024 * 1024, result.totalMemoryBytes)
        assertEquals(1500L * 1024 * 1024, result.availableMemoryBytes)
        assertTrue(result.lowMemoryDevice)
        assertEquals(256L * 1024 * 1024, result.thresholdBytes)
    }
}
