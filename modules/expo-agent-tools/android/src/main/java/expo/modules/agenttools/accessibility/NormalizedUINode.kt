package expo.modules.agenttools.accessibility

import android.graphics.Rect
import org.json.JSONArray
import org.json.JSONObject

data class NormalizedUINode(
    val id: String,
    val text: String,
    val contentDescription: String,
    val className: String,
    val resourceId: String,
    val isClickable: Boolean,
    val isEnabled: Boolean,
    val isFocused: Boolean,
    val isScrollable: Boolean,
    val isCheckable: Boolean,
    val isChecked: Boolean,
    val isEditable: Boolean,
    val bounds: Rect,
    val depth: Int
) {
    val centerX: Float
        get() = bounds.exactCenterX()

    val centerY: Float
        get() = bounds.exactCenterY()

    val displayText: String
        get() = when {
            text.isNotBlank() -> text
            contentDescription.isNotBlank() -> contentDescription
            resourceId.isNotBlank() -> resourceId.substringAfterLast(":id/")
            else -> ""
        }

    fun toJsonObject(): JSONObject {
        return JSONObject().apply {
            put("id", id)
            put("text", text)
            put("contentDescription", contentDescription)
            put("displayText", displayText)
            put("className", className)
            put("resourceId", resourceId)
            put("isClickable", isClickable)
            put("isEnabled", isEnabled)
            put("isFocused", isFocused)
            put("isScrollable", isScrollable)
            put("isCheckable", isCheckable)
            put("isChecked", isChecked)
            put("isEditable", isEditable)
            put("bounds", JSONArray().apply {
                put(bounds.left)
                put(bounds.top)
                put(bounds.right)
                put(bounds.bottom)
            })
            put("centerX", centerX)
            put("centerY", centerY)
            put("depth", depth)
        }
    }
}
