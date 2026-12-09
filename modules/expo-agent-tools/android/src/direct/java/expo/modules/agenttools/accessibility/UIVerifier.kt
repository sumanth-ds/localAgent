package expo.modules.agenttools.accessibility

import android.os.Handler
import android.os.Looper
import android.util.Log

object UIVerifier {
    private const val TAG = "UIVerifier"

    data class StateSnapshot(
        val foregroundPackage: String,
        val nodeCount: Int,
        val focusedNodeId: String?,
        val timestamp: Long
    )

    fun captureSnapshot(): StateSnapshot {
        val nodes = UIHierarchyInspector.inspectCurrentHierarchy(forceRefresh = true)
        val focused = nodes.find { it.isFocused }?.id
        return StateSnapshot(
            foregroundPackage = AgentAccessibilityService.currentForegroundPackage,
            nodeCount = nodes.size,
            focusedNodeId = focused,
            timestamp = System.currentTimeMillis()
        )
    }

    fun verifyStateChanged(
        before: StateSnapshot,
        expectedPackage: String? = null,
        timeoutMs: Long = 1000L
    ): Boolean {
        val startTime = System.currentTimeMillis()
        while (System.currentTimeMillis() - startTime < timeoutMs) {
            val currentPkg = AgentAccessibilityService.currentForegroundPackage
            if (!expectedPackage.isNullOrEmpty() && currentPkg.equals(expectedPackage, ignoreCase = true)) {
                return true
            }

            // Check if UI tree updated
            val currentNodes = UIHierarchyInspector.inspectCurrentHierarchy(forceRefresh = true)
            if (currentNodes.size != before.nodeCount) {
                return true
            }

            val currentFocused = currentNodes.find { it.isFocused }?.id
            if (currentFocused != null && currentFocused != before.focusedNodeId) {
                return true
            }

            try {
                Thread.sleep(100)
            } catch (_: InterruptedException) {
                break
            }
        }
        return false
    }
}
