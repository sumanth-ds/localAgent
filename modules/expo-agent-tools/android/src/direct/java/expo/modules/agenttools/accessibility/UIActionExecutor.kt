package expo.modules.agenttools.accessibility

import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo

object UIActionExecutor {
    private const val TAG = "UIActionExecutor"

    data class UIActionResult(
        val success: Boolean,
        val action: String,
        val message: String,
        val method: String // "NODE_ACTION" or "GESTURE_FALLBACK" or "GLOBAL_ACTION"
    )

    fun executeAction(
        nodeId: String,
        action: String,
        params: Map<String, Any> = emptyMap()
    ): UIActionResult {
        val service = AgentAccessibilityService.instance
            ?: return UIActionResult(false, action, "Accessibility Service is not enabled or running", "NONE")

        val upperAction = action.uppercase()

        // 1. Handle Navigation / Global Actions directly
        when (upperAction) {
            "BACK" -> {
                val ok = service.executeGlobal(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK)
                return UIActionResult(ok, upperAction, if (ok) "Navigated back" else "Failed to navigate back", "GLOBAL_ACTION")
            }
            "HOME" -> {
                val ok = service.executeGlobal(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_HOME)
                return UIActionResult(ok, upperAction, if (ok) "Navigated home" else "Failed to navigate home", "GLOBAL_ACTION")
            }
            "RECENTS" -> {
                val ok = service.executeGlobal(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_RECENTS)
                return UIActionResult(ok, upperAction, if (ok) "Opened recents" else "Failed to open recents", "GLOBAL_ACTION")
            }
        }

        // 2. Resolve target node from active hierarchy (with semantic fallback if list shifted)
        val root = service.getRootNode()
            ?: return UIActionResult(false, upperAction, "Cannot access active window root node", "NONE")

        val targetNode = UIHierarchyInspector.findNodeByPath(root, nodeId)
            ?: UIHierarchyInspector.findNodeFallback(
                root = root,
                resourceId = params["resourceId"] as? String,
                text = params["targetText"] as? String ?: params["label"] as? String,
                contentDescription = params["contentDescription"] as? String
            )
        if (targetNode == null) {
            try { root.recycle() } catch (_: Exception) {}
            return UIActionResult(false, upperAction, "Node not found at path: $nodeId", "NONE")
        }

        try {
            return when (upperAction) {
                "CLICK" -> performClick(service, targetNode)
                "LONG_CLICK" -> performLongClick(service, targetNode)
                "TYPE" -> {
                    val textToType = params["text"] as? String ?: ""
                    performType(targetNode, textToType)
                }
                "CLEAR_TEXT" -> performClearText(targetNode)
                "SCROLL" -> {
                    val direction = (params["direction"] as? String)?.lowercase() ?: "forward"
                    performScroll(service, targetNode, direction)
                }
                "SWIPE" -> {
                    val direction = (params["direction"] as? String)?.lowercase() ?: "up"
                    performSwipe(service, targetNode, direction)
                }
                "FOCUS" -> {
                    val ok = targetNode.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
                    UIActionResult(ok, upperAction, if (ok) "Focused element" else "Cannot focus element", "NODE_ACTION")
                }
                "SELECT" -> {
                    val ok = targetNode.performAction(AccessibilityNodeInfo.ACTION_SELECT)
                    UIActionResult(ok, upperAction, if (ok) "Selected element" else "Cannot select element", "NODE_ACTION")
                }
                "CHECK" -> {
                    if (targetNode.isChecked) {
                        UIActionResult(true, upperAction, "Element is already checked", "NODE_ACTION")
                    } else {
                        performClick(service, targetNode)
                    }
                }
                "UNCHECK" -> {
                    if (!targetNode.isChecked) {
                        UIActionResult(true, upperAction, "Element is already unchecked", "NODE_ACTION")
                    } else {
                        performClick(service, targetNode)
                    }
                }
                "EXPAND" -> {
                    val ok = targetNode.performAction(AccessibilityNodeInfo.ACTION_EXPAND)
                    UIActionResult(ok, upperAction, if (ok) "Expanded node" else "Cannot expand node", "NODE_ACTION")
                }
                "COLLAPSE" -> {
                    val ok = targetNode.performAction(AccessibilityNodeInfo.ACTION_COLLAPSE)
                    UIActionResult(ok, upperAction, if (ok) "Collapsed node" else "Cannot collapse node", "NODE_ACTION")
                }
                else -> UIActionResult(false, upperAction, "Unsupported UI action: $upperAction", "NONE")
            }
        } finally {
            try { targetNode.recycle() } catch (_: Exception) {}
            try { root.recycle() } catch (_: Exception) {}
            UIHierarchyInspector.invalidateCache()
        }
    }

    private fun performClick(service: AgentAccessibilityService, node: AccessibilityNodeInfo): UIActionResult {
        // First try standard Accessibility node action
        if (node.isClickable) {
            val ok = node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            if (ok) return UIActionResult(true, "CLICK", "Clicked node via Accessibility action", "NODE_ACTION")
        }

        // Second, try clickable parent
        var parent = node.parent
        while (parent != null) {
            if (parent.isClickable) {
                val ok = parent.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                try { parent.recycle() } catch (_: Exception) {}
                if (ok) return UIActionResult(true, "CLICK", "Clicked clickable parent node", "NODE_ACTION")
                break
            }
            val nextParent = parent.parent
            try { parent.recycle() } catch (_: Exception) {}
            parent = nextParent
        }

        // Third, fallback to coordinate tap via gesture
        val bounds = android.graphics.Rect()
        node.getBoundsInScreen(bounds)
        val cx = bounds.exactCenterX()
        val cy = bounds.exactCenterY()

        val gestureSent = service.dispatchTap(cx, cy)
        return UIActionResult(
            gestureSent,
            "CLICK",
            if (gestureSent) "Dispatched tap gesture to ($cx, $cy)" else "Failed to dispatch tap gesture",
            "GESTURE_FALLBACK"
        )
    }

    private fun performLongClick(service: AgentAccessibilityService, node: AccessibilityNodeInfo): UIActionResult {
        if (node.isLongClickable) {
            val ok = node.performAction(AccessibilityNodeInfo.ACTION_LONG_CLICK)
            if (ok) return UIActionResult(true, "LONG_CLICK", "Long clicked node via Accessibility action", "NODE_ACTION")
        }

        val bounds = android.graphics.Rect()
        node.getBoundsInScreen(bounds)
        val cx = bounds.exactCenterX()
        val cy = bounds.exactCenterY()

        val gestureSent = service.dispatchSwipe(cx, cy, cx, cy, 800L)
        return UIActionResult(
            gestureSent,
            "LONG_CLICK",
            if (gestureSent) "Dispatched long-press gesture" else "Failed to dispatch gesture",
            "GESTURE_FALLBACK"
        )
    }

    private fun performType(node: AccessibilityNodeInfo, text: String): UIActionResult {
        if (!node.isEditable) {
            return UIActionResult(false, "TYPE", "Target node is not an editable input field", "NODE_ACTION")
        }
        node.performAction(AccessibilityNodeInfo.ACTION_FOCUS)

        val arguments = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        }
        val ok = node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, arguments)
        return UIActionResult(ok, "TYPE", if (ok) "Entered text successfully" else "Failed to set text", "NODE_ACTION")
    }

    private fun performClearText(node: AccessibilityNodeInfo): UIActionResult {
        if (!node.isEditable) {
            return UIActionResult(false, "CLEAR_TEXT", "Target node is not editable", "NODE_ACTION")
        }
        val arguments = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, "")
        }
        val ok = node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, arguments)
        return UIActionResult(ok, "CLEAR_TEXT", if (ok) "Cleared text" else "Failed to clear text", "NODE_ACTION")
    }

    private fun performScroll(
        service: AgentAccessibilityService,
        node: AccessibilityNodeInfo,
        direction: String
    ): UIActionResult {
        val action = if (direction == "backward" || direction == "up") {
            AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
        } else {
            AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
        }

        if (node.isScrollable && node.performAction(action)) {
            return UIActionResult(true, "SCROLL", "Scrolled node successfully", "NODE_ACTION")
        }

        // Fallback to gesture scroll on node bounds
        val bounds = android.graphics.Rect()
        node.getBoundsInScreen(bounds)
        val cx = bounds.exactCenterX()
        val startY = if (direction == "backward" || direction == "up") bounds.top + 100f else bounds.bottom - 100f
        val endY = if (direction == "backward" || direction == "up") bounds.bottom - 100f else bounds.top + 100f

        val gestureOk = service.dispatchSwipe(cx, startY, cx, endY, 350L)
        return UIActionResult(gestureOk, "SCROLL", "Dispatched scroll swipe gesture", "GESTURE_FALLBACK")
    }

    private fun performSwipe(
        service: AgentAccessibilityService,
        node: AccessibilityNodeInfo,
        direction: String
    ): UIActionResult {
        val bounds = android.graphics.Rect()
        node.getBoundsInScreen(bounds)
        val cx = bounds.exactCenterX()
        val cy = bounds.exactCenterY()

        val (sx, sy, ex, ey) = when (direction) {
            "left" -> listOf(bounds.right - 50f, cy, bounds.left + 50f, cy)
            "right" -> listOf(bounds.left + 50f, cy, bounds.right - 50f, cy)
            "up" -> listOf(cx, bounds.bottom - 100f, cx, bounds.top + 100f)
            "down" -> listOf(cx, bounds.top + 100f, cx, bounds.bottom - 100f)
            else -> listOf(cx, bounds.bottom - 100f, cx, bounds.top + 100f)
        }

        val ok = service.dispatchSwipe(sx, sy, ex, ey, 300L)
        return UIActionResult(ok, "SWIPE", "Dispatched $direction swipe gesture", "GESTURE_FALLBACK")
    }
}
