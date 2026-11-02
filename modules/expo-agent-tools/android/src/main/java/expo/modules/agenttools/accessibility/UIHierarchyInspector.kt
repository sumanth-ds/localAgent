package expo.modules.agenttools.accessibility

import android.graphics.Rect
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject

object UIHierarchyInspector {
    private const val TAG = "UIHierarchyInspector"
    private const val MAX_DEPTH = 15
    private const val MAX_NODES = 150

    private var cachedNodes: List<NormalizedUINode> = emptyList()
    private var lastCacheTimestamp: Long = 0L
    private const val CACHE_TTL_MS = 1500L

    @Synchronized
    fun inspectCurrentHierarchy(forceRefresh: Boolean = false): List<NormalizedUINode> {
        val now = System.currentTimeMillis()
        if (!forceRefresh && cachedNodes.isNotEmpty() && (now - lastCacheTimestamp) < CACHE_TTL_MS) {
            return cachedNodes
        }

        val service = AgentAccessibilityService.instance ?: return emptyList()
        val rootNode = service.getRootNode() ?: return emptyList()

        val results = mutableListOf<NormalizedUINode>()
        try {
            traverseNode(rootNode, 0, "root", results)
        } catch (e: Exception) {
            Log.e(TAG, "Error inspecting hierarchy", e)
        } finally {
            try {
                rootNode.recycle()
            } catch (_: Exception) {}
        }

        cachedNodes = results
        lastCacheTimestamp = now
        return results
    }

    private fun traverseNode(
        node: AccessibilityNodeInfo,
        depth: Int,
        path: String,
        results: MutableList<NormalizedUINode>
    ) {
        if (depth > MAX_DEPTH || results.size >= MAX_NODES) return

        val bounds = Rect()
        node.getBoundsInScreen(bounds)

        // Ignore offscreen or 0-area nodes
        if (bounds.width() > 0 && bounds.height() > 0) {
            val text = node.text?.toString() ?: ""
            val desc = node.contentDescription?.toString() ?: ""
            val resId = node.viewIdResourceName ?: ""
            val isClickable = node.isClickable
            val isScrollable = node.isScrollable
            val isEditable = node.isEditable

            // Include if interactive or has informational text/desc
            if (isClickable || isScrollable || isEditable || text.isNotBlank() || desc.isNotBlank()) {
                results.add(
                    NormalizedUINode(
                        id = path,
                        text = text,
                        contentDescription = desc,
                        className = node.className?.toString() ?: "",
                        resourceId = resId,
                        isClickable = isClickable,
                        isEnabled = node.isEnabled,
                        isFocused = node.isFocused,
                        isScrollable = isScrollable,
                        isCheckable = node.isCheckable,
                        isChecked = node.isChecked,
                        isEditable = isEditable,
                        bounds = bounds,
                        depth = depth
                    )
                )
            }
        }

        val childCount = node.childCount
        for (i in 0 until childCount) {
            if (results.size >= MAX_NODES) break
            val child = node.getChild(i) ?: continue
            try {
                traverseNode(child, depth + 1, "$path/$i", results)
            } finally {
                try {
                    child.recycle()
                } catch (_: Exception) {}
            }
        }
    }

    fun findNodeByPath(root: AccessibilityNodeInfo, path: String): AccessibilityNodeInfo? {
        if (path == "root") return root
        val parts = path.removePrefix("root/").split("/")
        var current: AccessibilityNodeInfo? = root

        for (part in parts) {
            val idx = part.toIntOrNull() ?: return null
            if (current == null || idx >= current.childCount) return null
            val next = current.getChild(idx)
            current = next
        }
        return current
    }

    fun invalidateCache() {
        cachedNodes = emptyList()
        lastCacheTimestamp = 0L
    }

    fun toCompactJson(nodes: List<NormalizedUINode>): String {
        val array = JSONArray()
        for (node in nodes) {
            array.put(node.toJsonObject())
        }
        return JSONObject().apply {
            put("count", nodes.size)
            put("foregroundPackage", AgentAccessibilityService.currentForegroundPackage)
            put("nodes", array)
        }.toString()
    }
}
