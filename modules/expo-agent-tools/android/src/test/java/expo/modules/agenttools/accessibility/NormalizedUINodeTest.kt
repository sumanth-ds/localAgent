package expo.modules.agenttools.accessibility

import android.graphics.Rect
import org.json.JSONArray
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("NormalizedUINode display and JSON projection")
class NormalizedUINodeTest {

    private fun node(
        id: String = "node-1",
        text: String = "",
        description: String = "",
        resourceId: String = ""
    ): NormalizedUINode {
        val bounds = Rect()
        bounds.left = 10
        bounds.top = 20
        bounds.right = 30
        bounds.bottom = 40
        return NormalizedUINode(
            id = id,
            text = text,
            contentDescription = description,
            className = "android.widget.Button",
            resourceId = resourceId,
            isClickable = true,
            isEnabled = true,
            isFocused = false,
            isScrollable = false,
            isCheckable = false,
            isChecked = false,
            isEditable = false,
            bounds = bounds,
            depth = 3
        )
    }

    @Test
    fun `text has priority for display`() {
        assertEquals("Send", node(text = "Send", description = "Send message").displayText)
    }

    @Test
    fun `content description is the fallback`() {
        assertEquals("Send message", node(text = "", description = "Send message").displayText)
    }

    @Test
    fun `resource id suffix is the last fallback`() {
        assertEquals("send_button", node(resourceId = "com.app:id/send_button").displayText)
    }

    @Test
    fun `blank labels produce an empty display string`() {
        assertEquals("", node().displayText)
    }

    @Test
    fun `json projection includes interaction flags and bounds`() {
        val json = node(text = "Send", resourceId = "com.app:id/send").toJsonObject()

        assertEquals("node-1", json.getString("id"))
        assertEquals("Send", json.getString("text"))
        assertEquals("Send", json.getString("displayText"))
        assertEquals("android.widget.Button", json.getString("className"))
        assertTrue(json.getBoolean("isClickable"))
        assertTrue(json.getBoolean("isEnabled"))
        assertFalse(json.getBoolean("isFocused"))
        assertEquals(3, json.getInt("depth"))
        val bounds = json.getJSONArray("bounds")
        assertEquals(JSONArray(listOf(10, 20, 30, 40)).toString(), bounds.toString())
    }
}
