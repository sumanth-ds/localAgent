package expo.modules.localai

import android.content.ComponentCallbacks2
import expo.modules.localai.runtime.LiteRtLmBridge
import expo.modules.localai.runtime.RuntimeBackend
import expo.modules.localai.runtime.RuntimeConfig
import expo.modules.localai.runtime.RuntimeSession
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class LiteRtLmBridgeTest {
    @Test
    fun `initialize fails cleanly when model file does not exist`() {
        val bridge = LiteRtLmBridge()
        val (ok, err) = bridge.initialize(
            RuntimeConfig(
                modelPath = "/nonexistent/path/model.litertlm",
                backend = RuntimeBackend.CPU
            )
        )
        assertFalse(ok)
        assertNotNull(err)
        assertFalse(bridge.isReady())
        bridge.shutdown()
    }

    @Test
    fun `unload refuses while generation is active and succeeds when idle`() {
        val session = RuntimeSession()
        val bridge = LiteRtLmBridge(session)

        assertTrue(session.beginGeneration("active-req"))
        assertFalse(bridge.unload())

        // onTrimMemory must also defer while generating
        bridge.onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL)
        assertTrue(session.isGenerating())

        session.endGeneration("active-req")
        assertTrue(bridge.unload())
        bridge.shutdown()
    }
}
