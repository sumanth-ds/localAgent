package expo.modules.agenttools.accessibility

import expo.modules.agenttools.executor.ActionVerifier
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PlayAccessibilityBridgeTest {

    @Test
    fun `play bridge is unavailable and denies ui automation`() {
        val bridge = AccessibilityBridgeProvider.bridge
        assertFalse(bridge.isAvailable())
        assertEquals("play", bridge.getDistributionProfile())
        assertTrue(bridge.getForegroundContext() is ForegroundContext.Unavailable)

        val clickRes = bridge.executeUiClick("Send")
        assertFalse(clickRes.success)
        assertTrue(clickRes.blockedByPolicy)
        assertEquals("NOT_ATTEMPTED", clickRes.evidenceLevel)
    }

    @Test
    fun `action verifier returns unverifiable on play flavor`() {
        val verification = ActionVerifier.verifyAppLaunchedWithOutcome("com.whatsapp", timeoutMs = 50L)
        assertEquals(ActionVerifier.VerificationOutcome.UNVERIFIABLE, verification.outcome)
    }
}
