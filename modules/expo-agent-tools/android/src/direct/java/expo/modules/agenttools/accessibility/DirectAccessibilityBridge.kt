package expo.modules.agenttools.accessibility

import android.accessibilityservice.AccessibilityService
import android.os.SystemClock
import android.util.Log
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject

object DirectAccessibilityBridge : AccessibilityBridge {
    private const val TAG = "DirectAccessibilityBridge"

    override fun isAvailable(): Boolean = AgentAccessibilityService.isServiceRunning

    override fun getDistributionProfile(): String = "direct"

    override fun getForegroundContext(): ForegroundContext {
        if (!AgentAccessibilityService.isServiceRunning) {
            return ForegroundContext.Unavailable("AccessibilityService is not running.")
        }
        val pkg = AgentAccessibilityService.currentForegroundPackage
        return if (pkg.isNotBlank()) {
            ForegroundContext.Available(pkg, AgentAccessibilityService.currentActivityName)
        } else {
            ForegroundContext.Unavailable("Foreground package not yet observed.")
        }
    }

    override fun executeUiClick(target: String): BridgeActionResult {
        val currentPkg = AgentAccessibilityService.currentForegroundPackage
        if (currentPkg.isNotBlank()) {
            awaitWindowReadiness(currentPkg, target.takeIf { it.isNotBlank() }, 1200L)
        }
        val nodes = UIHierarchyInspector.inspectCurrentHierarchy(forceRefresh = true)
        val matches = FastUIMatcher.matchTarget(target, nodes)

        if (matches.isNotEmpty() && matches.first().confidence >= 0.70f) {
            val best = matches.first()
            val execRes = UIActionExecutor.executeAction(best.node.id, "CLICK")
            return BridgeActionResult(
                success = execRes.success,
                message = if (execRes.success) "Tapped ${best.node.displayText}." else execRes.message,
                evidenceLevel = if (execRes.success) "VERIFIED_COMPLETED" else "ATTEMPTED",
                method = "ACCESSIBILITY",
                confidence = best.confidence.toDouble(),
                matchedNode = best.node.displayText
            )
        }

        val visionSuccess = runBlocking {
            UIVisionFallback.findAndClickTextViaVision(target)
        }
        return if (visionSuccess) {
            BridgeActionResult(
                success = true,
                message = "Tapped $target via visual recognition.",
                evidenceLevel = "VERIFIED_COMPLETED",
                method = "VISION_FALLBACK",
                confidence = 0.85
            )
        } else {
            BridgeActionResult(
                success = false,
                message = "Couldn't find '$target' on the screen.",
                evidenceLevel = "ATTEMPTED",
                method = "ACCESSIBILITY",
                confidence = if (matches.isNotEmpty()) matches.first().confidence.toDouble() else 0.0
            )
        }
    }

    override fun executeUiType(target: String, text: String): BridgeActionResult {
        val nodes = UIHierarchyInspector.inspectCurrentHierarchy(forceRefresh = true)
        val targetNode = if (target.isNotBlank()) {
            FastUIMatcher.matchTarget(target, nodes).firstOrNull()?.node
        } else {
            nodes.find { it.isEditable && it.isFocused } ?: nodes.find { it.isEditable }
        }

        return if (targetNode != null) {
            val execRes = UIActionExecutor.executeAction(targetNode.id, "TYPE", mapOf("text" to text))
            BridgeActionResult(
                success = execRes.success,
                message = if (execRes.success) "Entered text." else execRes.message,
                evidenceLevel = if (execRes.success) "VERIFIED_COMPLETED" else "ATTEMPTED",
                method = "ACCESSIBILITY"
            )
        } else {
            BridgeActionResult(
                success = false,
                message = "No editable input field found.",
                evidenceLevel = "ATTEMPTED",
                method = "ACCESSIBILITY"
            )
        }
    }

    override fun executeUiScroll(direction: String): BridgeActionResult {
        val nodes = UIHierarchyInspector.inspectCurrentHierarchy(forceRefresh = true)
        val scrollable = nodes.find { it.isScrollable } ?: nodes.firstOrNull()
        return if (scrollable != null) {
            val execRes = UIActionExecutor.executeAction(scrollable.id, "SCROLL", mapOf("direction" to direction))
            BridgeActionResult(
                success = execRes.success,
                message = if (execRes.success) "Scrolled $direction." else execRes.message,
                evidenceLevel = if (execRes.success) "VERIFIED_COMPLETED" else "ATTEMPTED",
                method = "ACCESSIBILITY"
            )
        } else {
            BridgeActionResult(
                success = false,
                message = "No scrollable container found.",
                evidenceLevel = "ATTEMPTED",
                method = "ACCESSIBILITY"
            )
        }
    }

    override fun executeGlobalNavigation(actionName: String): Boolean {
        val service = AgentAccessibilityService.instance
        if (service == null) {
            Log.w(TAG, "Cannot navigate $actionName: AccessibilityService not connected")
            return false
        }
        val globalAction = when (actionName.uppercase()) {
            "BACK" -> AccessibilityService.GLOBAL_ACTION_BACK
            "HOME" -> AccessibilityService.GLOBAL_ACTION_HOME
            "RECENTS" -> AccessibilityService.GLOBAL_ACTION_RECENTS
            "NOTIFICATIONS" -> AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS
            "QUICK_SETTINGS" -> AccessibilityService.GLOBAL_ACTION_QUICK_SETTINGS
            else -> return false
        }
        return service.executeGlobal(globalAction)
    }

    override fun inspectUiJson(): String {
        val nodes = UIHierarchyInspector.inspectCurrentHierarchy(true)
        val array = JSONArray()
        nodes.forEach { array.put(it.toJsonObject()) }
        return JSONObject().apply {
            put("nodes", array)
            put("count", nodes.size)
        }.toString()
    }

    override fun extractListItemsJson(maxItems: Int): String {
        val items = UIHierarchyInspector.extractListCandidates(maxItems = maxItems)
        val array = JSONArray()
        for (item in items) {
            array.put(
                JSONObject().apply {
                    put("index", item.index)
                    put("title", item.title)
                    put("nodeId", item.nodeId)
                    put("resourceId", item.resourceId)
                    put("isClickable", item.isClickable)
                    put(
                        "bounds",
                        JSONObject().apply {
                            put("left", item.bounds.left)
                            put("top", item.bounds.top)
                            put("right", item.bounds.right)
                            put("bottom", item.bounds.bottom)
                        }
                    )
                }
            )
        }
        return JSONObject().apply {
            put("foregroundPackage", AgentAccessibilityService.currentForegroundPackage)
            put("items", array)
            put("count", items.size)
        }.toString()
    }

    override fun clickNodeById(nodeId: String): BridgeActionResult {
        if (!isAvailable()) {
            return BridgeActionResult(
                success = false,
                message = "AccessibilityService is not running.",
                evidenceLevel = "NOT_ATTEMPTED",
                method = "ACCESSIBILITY"
            )
        }
        val before = UIVerifier.captureSnapshot()
        val execRes = UIActionExecutor.executeAction(nodeId, "CLICK")
        if (!execRes.success) {
            return BridgeActionResult(
                success = false,
                message = execRes.message,
                evidenceLevel = "ATTEMPTED",
                method = execRes.method
            )
        }
        val changed = UIVerifier.verifyStateChanged(before, timeoutMs = 1000L)
        return BridgeActionResult(
            success = changed,
            message = if (changed) "Clicked element and observed screen update." else "Click dispatched, but screen state change was not observed.",
            evidenceLevel = if (changed) "VERIFIED_COMPLETED" else "OUTCOME_UNKNOWN",
            method = execRes.method
        )
    }

    override fun verifyMediaPlayback(expectedPackage: String?, timeoutMs: Long): BridgeActionResult {
        if (!isAvailable()) {
            return BridgeActionResult(
                success = false,
                message = "AccessibilityService is not running.",
                evidenceLevel = "NOT_ATTEMPTED",
                method = "ACCESSIBILITY"
            )
        }
        val evidence = MediaPlaybackVerifier.verifyWithTimeout(expectedPackage, timeoutMs)
        return BridgeActionResult(
            success = evidence.isPlayingVerified,
            message = evidence.reason,
            evidenceLevel = evidence.evidenceLevel,
            method = "ACCESSIBILITY"
        )
    }

    override fun awaitWindowReadiness(
        expectedPackage: String,
        expectedElementText: String?,
        timeoutMs: Long
    ): Boolean {
        val startTime = SystemClock.elapsedRealtime()
        if (AgentAccessibilityService.currentForegroundPackage.equals(expectedPackage, ignoreCase = true) &&
            expectedElementText.isNullOrBlank()) {
            return true
        }

        val latch = java.util.concurrent.CountDownLatch(1)
        val listener: (String, String) -> Unit = { pkg, _ ->
            if (pkg.equals(expectedPackage, ignoreCase = true)) {
                latch.countDown()
            }
        }
        AgentAccessibilityService.addWindowChangeListener(listener)

        try {
            while ((SystemClock.elapsedRealtime() - startTime) < timeoutMs) {
                val currentPkg = AgentAccessibilityService.currentForegroundPackage
                if (currentPkg.equals(expectedPackage, ignoreCase = true)) {
                    if (expectedElementText.isNullOrBlank()) {
                        return true
                    }
                    val nodes = UIHierarchyInspector.inspectCurrentHierarchy(forceRefresh = true)
                    if (nodes.any { node ->
                            node.text.contains(expectedElementText, ignoreCase = true) ||
                                node.contentDescription.contains(expectedElementText, ignoreCase = true)
                        }) {
                        return true
                    }
                }
                val remainingMs = timeoutMs - (SystemClock.elapsedRealtime() - startTime)
                if (remainingMs <= 0) break
                latch.await(minOf(remainingMs, 100L), java.util.concurrent.TimeUnit.MILLISECONDS)
            }
        } finally {
            AgentAccessibilityService.removeWindowChangeListener(listener)
        }
        return false
    }

    override fun executeUiAction(
        nodeId: String,
        action: String,
        params: Map<String, Any>
    ): BridgeActionResult {
        val execRes = UIActionExecutor.executeAction(nodeId, action, params)
        return BridgeActionResult(
            success = execRes.success,
            message = execRes.message,
            evidenceLevel = if (execRes.success) "VERIFIED_COMPLETED" else "ATTEMPTED",
            method = execRes.method
        )
    }

    override fun verifyUiStateChanged(expectedPackage: String?, timeoutMs: Long): Boolean {
        val snapshot = UIVerifier.captureSnapshot()
        return UIVerifier.verifyStateChanged(snapshot, expectedPackage, timeoutMs)
    }
}

object AccessibilityBridgeProvider {
    val bridge: AccessibilityBridge = DirectAccessibilityBridge
}
