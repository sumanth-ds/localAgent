package expo.modules.agenttools.automation

import android.os.SystemClock
import android.util.Log
import expo.modules.agenttools.accessibility.AgentAccessibilityService
import expo.modules.agenttools.accessibility.UIHierarchyInspector

/**
 * Condition-Driven Window Readiness Verifier (Subsystem 5).
 *
 * Replaces fragile fixed sleep delays (e.g. 1500ms) with event- and condition-driven polling.
 */
object WindowReadinessCondition {
    private const val TAG = "WindowReadiness"

    data class Condition(
        val expectedPackage: String,
        val expectedElementText: String? = null,
        val timeoutMs: Long = 4000L,
        val pollIntervalMs: Long = 100L
    )

    /**
     * Waits until the window state and accessibility tree satisfy the readiness condition,
     * or until the timeout expires.
     */
    fun awaitReadiness(condition: Condition): Boolean {
        val startTime = SystemClock.elapsedRealtime()
        Log.i(TAG, "Awaiting readiness for package '${condition.expectedPackage}', timeout=${condition.timeoutMs}ms")

        // Fast-path: already in expected foreground package
        if (AgentAccessibilityService.currentForegroundPackage.equals(condition.expectedPackage, ignoreCase = true) &&
            condition.expectedElementText.isNullOrBlank()) {
            return true
        }

        val latch = java.util.concurrent.CountDownLatch(1)
        val listener: (String, String) -> Unit = { pkg, _ ->
            if (pkg.equals(condition.expectedPackage, ignoreCase = true)) {
                latch.countDown()
            }
        }
        AgentAccessibilityService.addWindowChangeListener(listener)

        try {
            while ((SystemClock.elapsedRealtime() - startTime) < condition.timeoutMs) {
                val currentPkg = AgentAccessibilityService.currentForegroundPackage

                if (currentPkg.equals(condition.expectedPackage, ignoreCase = true)) {
                    if (condition.expectedElementText.isNullOrBlank()) {
                        Log.i(TAG, "Window package settled to '${condition.expectedPackage}' in ${SystemClock.elapsedRealtime() - startTime}ms")
                        return true
                    }

                    val nodes = UIHierarchyInspector.inspectCurrentHierarchy(forceRefresh = true)
                    if (nodes.isNotEmpty()) {
                        val found = nodes.any { node ->
                            node.text.contains(condition.expectedElementText, ignoreCase = true) ||
                            node.contentDescription.contains(condition.expectedElementText, ignoreCase = true)
                        }
                        if (found) {
                            Log.i(TAG, "Expected element '${condition.expectedElementText}' found in ${SystemClock.elapsedRealtime() - startTime}ms")
                            return true
                        }
                    }
                }

                val remainingMs = condition.timeoutMs - (SystemClock.elapsedRealtime() - startTime)
                if (remainingMs <= 0) break
                val waitTime = minOf(remainingMs, condition.pollIntervalMs)
                latch.await(waitTime, java.util.concurrent.TimeUnit.MILLISECONDS)
            }
        } finally {
            AgentAccessibilityService.removeWindowChangeListener(listener)
        }

        Log.w(TAG, "Window readiness timed out after ${condition.timeoutMs}ms for '${condition.expectedPackage}'")
        return false
    }
}
