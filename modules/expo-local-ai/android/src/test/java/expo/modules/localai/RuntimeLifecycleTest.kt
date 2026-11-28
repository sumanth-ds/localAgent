package expo.modules.localai

import expo.modules.localai.runtime.RuntimeSession
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class RuntimeLifecycleTest {
    @Test
    fun `RuntimeSession enforces single active generation at a time`() {
        val session = RuntimeSession()
        assertTrue(session.beginGeneration("req-1"))
        assertTrue(session.isGenerating())
        assertEquals("req-1", session.currentRequestId())

        assertFalse(session.beginGeneration("req-2"))

        session.endGeneration("req-2") // mismatched ID must not clear req-1
        assertTrue(session.isGenerating())

        session.endGeneration("req-1")
        assertFalse(session.isGenerating())
        assertNull(session.currentRequestId())
        session.shutdown()
    }

    @Test
    fun `RuntimeSession shutdown is idempotent`() {
        val session = RuntimeSession()
        session.shutdown()
        session.shutdown()
        assertFalse(session.beginGeneration("req-after-shutdown"))
    }
}
