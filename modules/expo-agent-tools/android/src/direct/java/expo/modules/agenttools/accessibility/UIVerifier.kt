package expo.modules.agenttools.accessibility

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

object UIVerifier {
    private const val TAG = "UIVerifier"

    data class StateSnapshot(
        val foregroundPackage: String,
        val nodeCount: Int,
        val focusedNodeId: String?,
        val semanticSignature: Int,
        val timestamp: Long
    )

    private fun computeSemanticSignature(nodes: List<NormalizedUINode>): Int {
        var hash = 17
        for (node in nodes) {
            hash = 31 * hash + node.id.hashCode()
            hash = 31 * hash + node.text.hashCode()
            hash = 31 * hash + node.contentDescription.hashCode()
            hash = 31 * hash + (if (node.isChecked) 1 else 0)
            hash = 31 * hash + (if (node.isEnabled) 1 else 0)
        }
        return hash
    }

    fun captureSnapshot(): StateSnapshot {
        val nodes = UIHierarchyInspector.inspectCurrentHierarchy(forceRefresh = true)
        val focused = nodes.find { it.isFocused }?.id
        return StateSnapshot(
            foregroundPackage = AgentAccessibilityService.currentForegroundPackage,
            nodeCount = nodes.size,
            focusedNodeId = focused,
            semanticSignature = computeSemanticSignature(nodes),
            timestamp = System.currentTimeMillis()
        )
    }

    fun verifyStateChanged(
        before: StateSnapshot,
        expectedPackage: String? = null,
        timeoutMs: Long = 1000L
    ): Boolean {
        val windowSignal = CountDownLatch(1)
        val listener: (String, String) -> Unit = { pkg, _ ->
            if (expectedPackage.isNullOrEmpty() || pkg.equals(expectedPackage, ignoreCase = true)) {
                windowSignal.countDown()
            }
        }
        AgentAccessibilityService.addWindowChangeListener(listener)

        try {
            val startTime = System.currentTimeMillis()
            while (System.currentTimeMillis() - startTime < timeoutMs) {
                val currentPkg = AgentAccessibilityService.currentForegroundPackage
                if (!expectedPackage.isNullOrEmpty() && currentPkg.equals(expectedPackage, ignoreCase = true)) {
                    return true
                }

                // Check semantic UI tree diff (handles toggle/text changes even when nodeCount is constant)
                val currentNodes = UIHierarchyInspector.inspectCurrentHierarchy(forceRefresh = true)
                if (currentNodes.size != before.nodeCount) {
                    return true
                }
                if (computeSemanticSignature(currentNodes) != before.semanticSignature) {
                    return true
                }

                val currentFocused = currentNodes.find { it.isFocused }?.id
                if (currentFocused != null && currentFocused != before.focusedNodeId) {
                    return true
                }

                val remaining = timeoutMs - (System.currentTimeMillis() - startTime)
                if (remaining <= 0) break
                windowSignal.await(minOf(remaining, 120L), TimeUnit.MILLISECONDS)
            }
        } finally {
            AgentAccessibilityService.removeWindowChangeListener(listener)
        }
        return false
    }
}
