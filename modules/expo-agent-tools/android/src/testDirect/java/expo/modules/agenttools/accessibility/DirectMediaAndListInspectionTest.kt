package expo.modules.agenttools.accessibility

import android.graphics.Rect
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class DirectMediaAndListInspectionTest {

    private fun node(
        id: String,
        text: String = "",
        desc: String = "",
        resId: String = "",
        clickable: Boolean = false,
        depth: Int = 4
    ) = NormalizedUINode(
        id = id,
        text = text,
        contentDescription = desc,
        className = "android.view.ViewGroup",
        resourceId = resId,
        isClickable = clickable,
        isEnabled = true,
        isFocused = false,
        isScrollable = false,
        isCheckable = false,
        isChecked = false,
        isEditable = false,
        bounds = Rect(0, 100, 1080, 400),
        depth = depth
    )

    @Test
    fun `extractListCandidates skips navigation chrome and preserves order`() {
        val nodes = listOf(
            node("root/0/0", text = "Home", clickable = true, depth = 2),
            node("root/0/1", text = "Search", clickable = true, depth = 2),
            node("root/1/0", text = "Dune Part Three Official Trailer", clickable = true, depth = 5),
            node("root/1/1", text = "Spider-Man Teaser Trailer", clickable = true, depth = 5)
        )

        val items = UIHierarchyInspector.extractListCandidates(nodes, maxItems = 5)
        assertEquals(2, items.size)
        assertEquals(0, items[0].index)
        assertEquals("Dune Part Three Official Trailer", items[0].title)
        assertEquals("root/1/0", items[0].nodeId)
        assertEquals(1, items[1].index)
        assertEquals("Spider-Man Teaser Trailer", items[1].title)
    }

    @Test
    fun `MediaPlaybackVerifier requires both foreground package and player UI evidence`() {
        val playerNodes = listOf(
            node("root/2/0", desc = "Pause video", resId = "com.google.android.youtube:id/player_control_play_pause_replay_button", clickable = true)
        )

        val verified = MediaPlaybackVerifier.evaluateNodes(
            expectedPackage = "com.google.android.youtube",
            foregroundPackage = "com.google.android.youtube",
            nodes = playerNodes
        )
        assertTrue(verified.isPlayingVerified)
        assertEquals("VERIFIED_COMPLETED", verified.evidenceLevel)

        // Wrong foreground package must NOT verify
        val wrongPkg = MediaPlaybackVerifier.evaluateNodes(
            expectedPackage = "com.google.android.youtube",
            foregroundPackage = "com.android.chrome",
            nodes = playerNodes
        )
        assertFalse(wrongPkg.isPlayingVerified)
        assertEquals("ATTEMPTED", wrongPkg.evidenceLevel)

        // Foreground package matches, but no player controls observed -> OUTCOME_UNKNOWN
        val noControls = MediaPlaybackVerifier.evaluateNodes(
            expectedPackage = "com.google.android.youtube",
            foregroundPackage = "com.google.android.youtube",
            nodes = listOf(node("root/1/0", text = "Search results", clickable = true))
        )
        assertFalse(noControls.isPlayingVerified)
        assertEquals("OUTCOME_UNKNOWN", noControls.evidenceLevel)
    }
}
