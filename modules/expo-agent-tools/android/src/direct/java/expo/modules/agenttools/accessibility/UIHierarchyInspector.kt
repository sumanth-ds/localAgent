package expo.modules.agenttools.accessibility

import android.graphics.Rect
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject

object UIHierarchyInspector {
    private const val TAG = "UIHierarchyInspector"
    private const val MAX_DEPTH = 24
    private const val MAX_SCAN_NODES = 320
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

        // Prioritize interactive elements over passive labels when capping at MAX_NODES
        val prioritized = if (results.size > MAX_NODES) {
            val interactive = results.filter { it.isClickable || it.isEditable || it.isScrollable || it.isCheckable }
            val passive = results.filterNot { it.isClickable || it.isEditable || it.isScrollable || it.isCheckable }
            (interactive + passive).take(MAX_NODES)
        } else {
            results
        }

        cachedNodes = prioritized
        lastCacheTimestamp = now
        return prioritized
    }

    private fun traverseNode(
        node: AccessibilityNodeInfo,
        depth: Int,
        path: String,
        results: MutableList<NormalizedUINode>
    ) {
        if (depth > MAX_DEPTH || results.size >= MAX_SCAN_NODES) return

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
            if (results.size >= MAX_SCAN_NODES) break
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
            val idx = part.toIntOrNull()
            if (idx == null || current == null || idx >= current.childCount) {
                if (current != null && current !== root) {
                    try { current.recycle() } catch (_: Exception) {}
                }
                return null
            }
            val next = current.getChild(idx)
            if (current !== root) {
                try { current.recycle() } catch (_: Exception) {}
            }
            current = next
        }
        return current
    }

    fun findNodeFallback(
        root: AccessibilityNodeInfo,
        resourceId: String? = null,
        text: String? = null,
        contentDescription: String? = null,
        depth: Int = 0
    ): AccessibilityNodeInfo? {
        if (depth > MAX_DEPTH) return null
        val resMatch = !resourceId.isNullOrBlank() && nodeMatches(root.viewIdResourceName, resourceId, exact = true)
        val textMatch = !text.isNullOrBlank() && nodeMatches(root.text?.toString(), text, exact = false)
        val descMatch = !contentDescription.isNullOrBlank() && nodeMatches(root.contentDescription?.toString(), contentDescription, exact = false)

        if (resMatch || textMatch || descMatch) {
            return root
        }

        for (i in 0 until root.childCount) {
            val child = root.getChild(i) ?: continue
            val found = findNodeFallback(child, resourceId, text, contentDescription, depth + 1)
            if (found != null) {
                if (found !== child) {
                    try { child.recycle() } catch (_: Exception) {}
                }
                return found
            }
            try { child.recycle() } catch (_: Exception) {}
        }
        return null
    }

    private fun nodeMatches(candidate: String?, target: String, exact: Boolean): Boolean {
        if (candidate.isNullOrBlank()) return false
        return if (exact) candidate.equals(target, ignoreCase = true)
        else candidate.contains(target, ignoreCase = true)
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

    data class ListCandidateItem(
        val index: Int,
        val title: String,
        val nodeId: String,
        val resourceId: String,
        val bounds: Rect,
        val isClickable: Boolean
    )

    fun extractListCandidates(
        nodes: List<NormalizedUINode> = inspectCurrentHierarchy(forceRefresh = true),
        maxItems: Int = 10
    ): List<ListCandidateItem> {
        val seenTitles = mutableSetOf<String>()
        val items = mutableListOf<ListCandidateItem>()

        for (node in nodes) {
            if (items.size >= maxItems) break
            val rawTitle = (node.text.ifBlank { node.contentDescription }).trim()
            if (rawTitle.length < 4) continue
            // Skip common navigation/chrome labels
            val lower = rawTitle.lowercase()
            if (lower in setOf("search", "back", "home", "shorts", "subscriptions", "library", "you", "more options", "navigate up")) {
                continue
            }
            if (!node.isClickable && node.depth < 3) continue
            if (!seenTitles.add(lower)) continue

            items.add(
                ListCandidateItem(
                    index = items.size,
                    title = rawTitle,
                    nodeId = node.id,
                    resourceId = node.resourceId,
                    bounds = node.bounds,
                    isClickable = node.isClickable
                )
            )
        }
        return items
    }
}
