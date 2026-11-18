package expo.modules.agenttools.accessibility

import android.graphics.Rect
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("FastUIMatcher target resolution")
class FastUIMatcherTest {

    private fun node(
        text: String = "",
        description: String = "",
        resourceId: String = "",
        clickable: Boolean = false,
        enabled: Boolean = false,
        depth: Int = 10
    ) = NormalizedUINode(
        id = "node",
        text = text,
        contentDescription = description,
        className = "android.widget.TextView",
        resourceId = resourceId,
        isClickable = clickable,
        isEnabled = enabled,
        isFocused = false,
        isScrollable = false,
        isCheckable = false,
        isChecked = false,
        isEditable = false,
        bounds = Rect(),
        depth = depth
    )

    @Test
    fun `empty targets and empty hierarchies return no candidates`() {
        assertTrue(FastUIMatcher.matchTarget("", listOf(node(text = "Settings"))).isEmpty())
        assertTrue(FastUIMatcher.matchTarget("settings", emptyList()).isEmpty())
        assertTrue(FastUIMatcher.matchTarget("   ", listOf(node(text = "Settings"))).isEmpty())
    }

    @Test
    fun `exact text match has the highest confidence`() {
        val candidates = FastUIMatcher.matchTarget("Settings", listOf(node(text = "Settings")))

        assertEquals(1, candidates.size)
        assertEquals(1.0f, candidates.first().confidence)
        assertEquals("EXACT", candidates.first().matchType)
        assertEquals("text", candidates.first().matchedField)
    }

    @Test
    fun `exact content description match is recognised`() {
        val candidates = FastUIMatcher.matchTarget("Open camera", listOf(node(description = "Open camera")))

        assertEquals("EXACT", candidates.single().matchType)
        assertEquals("contentDescription", candidates.single().matchedField)
    }

    @Test
    fun `case insensitive match is scored below exact`() {
        val candidates = FastUIMatcher.matchTarget("settings", listOf(node(text = "Settings")))

        assertEquals("CASE_INSENSITIVE", candidates.single().matchType)
        assertEquals(0.95f, candidates.single().confidence)
    }

    @Test
    fun `resource id suffix matches`() {
        val candidates = FastUIMatcher.matchTarget(
            "submit",
            listOf(node(resourceId = "com.example.app:id/submit"))
        )

        assertEquals("RESOURCE_ID", candidates.single().matchType)
        assertEquals(0.90f, candidates.single().confidence)
    }

    @Test
    fun `punctuation and spacing are normalised`() {
        val candidates = FastUIMatcher.matchTarget("sign in", listOf(node(text = "Sign In!")))

        assertEquals("NORMALIZED", candidates.single().matchType)
        assertEquals(0.90f, candidates.single().confidence)
    }

    @Test
    fun `substring matches receive a proportional score`() {
        val candidates = FastUIMatcher.matchTarget("settings", listOf(node(text = "Open settings now")))

        assertEquals("SUBSTRING", candidates.single().matchType)
        assertTrue(candidates.single().confidence in 0.75f..0.87f)
    }

    @Test
    fun `fuzzy typo matches are accepted`() {
        val candidates = FastUIMatcher.matchTarget("setings", listOf(node(text = "Settings")))

        assertEquals("FUZZY", candidates.single().matchType)
        assertTrue(candidates.single().confidence in 0.70f..0.80f)
    }

    @Test
    fun `unrelated nodes are ignored`() {
        assertTrue(FastUIMatcher.matchTarget("camera", listOf(node(text = "Bluetooth"))).isEmpty())
    }

    @Test
    fun `clickable and shallow nodes rank above plain matches`() {
        val plain = node(text = "open", enabled = false, depth = 12)
        val actionable = node(text = "open", clickable = true, enabled = true, depth = 2)

        val candidates = FastUIMatcher.matchTarget("Open", listOf(plain, actionable))

        assertEquals(2, candidates.size)
        assertEquals(actionable, candidates.first().node)
        assertTrue(candidates.first().confidence >= candidates.last().confidence)
    }

    @Test
    fun `levenshtein similarity handles identical and empty strings`() {
        assertEquals(1.0f, FastUIMatcher.calculateSimilarity("settings", "settings"))
        assertEquals(0.0f, FastUIMatcher.calculateSimilarity("", "settings"))
        assertEquals(0.0f, FastUIMatcher.calculateSimilarity("settings", ""))
        assertTrue(FastUIMatcher.calculateSimilarity("settings", "setings") > 0.8f)
    }
}
