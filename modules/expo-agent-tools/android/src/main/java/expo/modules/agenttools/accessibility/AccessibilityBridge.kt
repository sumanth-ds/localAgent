package expo.modules.agenttools.accessibility

sealed class ForegroundContext {
    data class Available(val packageName: String, val activityName: String = "") : ForegroundContext()
    data class Unavailable(val reason: String) : ForegroundContext()
}

data class BridgeActionResult(
    val success: Boolean,
    val message: String,
    val evidenceLevel: String = "NOT_ATTEMPTED",
    val method: String? = null,
    val confidence: Double? = null,
    val matchedNode: String? = null,
    val blockedByPolicy: Boolean = false
)

/**
 * Distribution-neutral boundary for UI accessibility capabilities.
 * Shared code in src/main/ must depend only on this interface and never
 * reference src/direct/ implementations directly.
 */
interface AccessibilityBridge {
    fun isAvailable(): Boolean
    fun getDistributionProfile(): String
    fun getForegroundContext(): ForegroundContext
    fun executeUiClick(target: String): BridgeActionResult
    fun executeUiType(target: String, text: String): BridgeActionResult
    fun executeUiScroll(direction: String): BridgeActionResult
    fun executeGlobalNavigation(actionName: String): Boolean
    fun inspectUiJson(): String
    fun extractListItemsJson(maxItems: Int = 10): String
    fun clickNodeById(nodeId: String): BridgeActionResult
    fun verifyMediaPlayback(expectedPackage: String?, timeoutMs: Long = 1500L): BridgeActionResult
    fun awaitWindowReadiness(expectedPackage: String, expectedElementText: String?, timeoutMs: Long): Boolean
    fun executeUiAction(nodeId: String, action: String, params: Map<String, Any> = emptyMap()): BridgeActionResult
    fun verifyUiStateChanged(expectedPackage: String? = null, timeoutMs: Long = 1000L): Boolean
}
