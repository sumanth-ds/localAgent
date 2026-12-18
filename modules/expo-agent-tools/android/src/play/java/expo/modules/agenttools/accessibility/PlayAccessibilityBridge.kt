package expo.modules.agenttools.accessibility

import org.json.JSONArray
import org.json.JSONObject

object PlayAccessibilityBridge : AccessibilityBridge {
    private const val POLICY_REASON =
        "UI accessibility automation is excluded from the Google Play distribution."

    override fun isAvailable(): Boolean = false

    override fun getDistributionProfile(): String = "play"

    override fun getForegroundContext(): ForegroundContext =
        ForegroundContext.Unavailable(POLICY_REASON)

    override fun executeUiClick(target: String): BridgeActionResult =
        BridgeActionResult(
            success = false,
            message = POLICY_REASON,
            evidenceLevel = "NOT_ATTEMPTED",
            blockedByPolicy = true
        )

    override fun executeUiType(target: String, text: String): BridgeActionResult =
        BridgeActionResult(
            success = false,
            message = POLICY_REASON,
            evidenceLevel = "NOT_ATTEMPTED",
            blockedByPolicy = true
        )

    override fun executeUiScroll(direction: String): BridgeActionResult =
        BridgeActionResult(
            success = false,
            message = POLICY_REASON,
            evidenceLevel = "NOT_ATTEMPTED",
            blockedByPolicy = true
        )

    override fun executeGlobalNavigation(actionName: String): Boolean = false

    override fun inspectUiJson(): String =
        JSONObject().apply {
            put("nodes", JSONArray())
            put("count", 0)
            put("blockedByPolicy", true)
            put("reason", POLICY_REASON)
        }.toString()

    override fun extractListItemsJson(maxItems: Int): String =
        JSONObject().apply {
            put("items", JSONArray())
            put("count", 0)
            put("blockedByPolicy", true)
            put("reason", POLICY_REASON)
        }.toString()

    override fun clickNodeById(nodeId: String): BridgeActionResult =
        BridgeActionResult(
            success = false,
            message = POLICY_REASON,
            evidenceLevel = "NOT_ATTEMPTED",
            blockedByPolicy = true
        )

    override fun verifyMediaPlayback(expectedPackage: String?, timeoutMs: Long): BridgeActionResult =
        BridgeActionResult(
            success = false,
            message = POLICY_REASON,
            evidenceLevel = "NOT_ATTEMPTED",
            blockedByPolicy = true
        )

    override fun awaitWindowReadiness(
        expectedPackage: String,
        expectedElementText: String?,
        timeoutMs: Long
    ): Boolean = false

    override fun executeUiAction(
        nodeId: String,
        action: String,
        params: Map<String, Any>
    ): BridgeActionResult =
        BridgeActionResult(
            success = false,
            message = POLICY_REASON,
            evidenceLevel = "NOT_ATTEMPTED",
            blockedByPolicy = true
        )

    override fun verifyUiStateChanged(expectedPackage: String?, timeoutMs: Long): Boolean = false
}

object AccessibilityBridgeProvider {
    val bridge: AccessibilityBridge = PlayAccessibilityBridge
}
