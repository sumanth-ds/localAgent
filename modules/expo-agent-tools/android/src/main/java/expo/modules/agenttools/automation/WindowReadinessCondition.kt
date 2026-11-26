package expo.modules.agenttools.automation

import android.util.Log
import expo.modules.agenttools.accessibility.AccessibilityBridgeProvider

/**
 * Condition-Driven Window Readiness Verifier (Subsystem 5).
 * Delegates window readiness observation to the distribution-specific AccessibilityBridge.
 */
object WindowReadinessCondition {
    private const val TAG = "WindowReadiness"

    data class Condition(
        val expectedPackage: String,
        val expectedElementText: String? = null,
        val timeoutMs: Long = 4000L,
        val pollIntervalMs: Long = 100L
    )

    fun awaitReadiness(condition: Condition): Boolean {
        val bridge = AccessibilityBridgeProvider.bridge
        if (!bridge.isAvailable()) {
            Log.d(TAG, "AccessibilityBridge unavailable on ${bridge.getDistributionProfile()}; cannot observe window readiness.")
            return false
        }
        return bridge.awaitWindowReadiness(
            expectedPackage = condition.expectedPackage,
            expectedElementText = condition.expectedElementText,
            timeoutMs = condition.timeoutMs
        )
    }
}
