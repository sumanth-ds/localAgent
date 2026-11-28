package expo.modules.agenttools.accessibility

import android.os.SystemClock

/**
 * Verifies media playback on the direct distribution profile.
 * Never relies on AudioManager.isMusicActive alone: requires foreground package
 * match (when expectedPackage is provided) AND observable player UI evidence
 * (e.g. pause/replay button, seekbar, or player surface).
 */
object MediaPlaybackVerifier {

    data class PlaybackEvidence(
        val isPlayingVerified: Boolean,
        val foregroundPackage: String,
        val evidenceLevel: String,
        val reason: String
    )

    private val PLAYER_PAUSE_KEYWORDS = listOf("pause", "pause video", "pause playback")
    private val PLAYER_RESOURCE_HINTS = listOf(
        "player_control_play_pause_replay_button",
        "time_bar",
        "player_view",
        "watch_player",
        "exo_pause",
        "exo_progress"
    )

    fun evaluateNodes(
        expectedPackage: String?,
        foregroundPackage: String,
        nodes: List<NormalizedUINode>
    ): PlaybackEvidence {
        if (!expectedPackage.isNullOrBlank() &&
            !foregroundPackage.equals(expectedPackage, ignoreCase = true)
        ) {
            return PlaybackEvidence(
                isPlayingVerified = false,
                foregroundPackage = foregroundPackage,
                evidenceLevel = "ATTEMPTED",
                reason = "Expected '$expectedPackage' in foreground, observed '$foregroundPackage'."
            )
        }

        val hasPauseControl = nodes.any { node ->
            val combined = "${node.text} ${node.contentDescription}".lowercase()
            PLAYER_PAUSE_KEYWORDS.any { kw -> combined.contains(kw) }
        }

        val hasPlayerSurface = nodes.any { node ->
            val resLower = node.resourceId.lowercase()
            PLAYER_RESOURCE_HINTS.any { hint -> resLower.contains(hint) }
        }

        if (hasPauseControl || hasPlayerSurface) {
            return PlaybackEvidence(
                isPlayingVerified = true,
                foregroundPackage = foregroundPackage,
                evidenceLevel = "VERIFIED_COMPLETED",
                reason = "Observed active player controls in '$foregroundPackage'."
            )
        }

        return PlaybackEvidence(
            isPlayingVerified = false,
            foregroundPackage = foregroundPackage,
            evidenceLevel = "OUTCOME_UNKNOWN",
            reason = "Target app '$foregroundPackage' is in foreground, but active playback controls were not observed."
        )
    }

    fun verifyWithTimeout(expectedPackage: String?, timeoutMs: Long = 1500L): PlaybackEvidence {
        val start = SystemClock.uptimeMillis()
        var lastEvidence = PlaybackEvidence(
            isPlayingVerified = false,
            foregroundPackage = AgentAccessibilityService.currentForegroundPackage,
            evidenceLevel = "OUTCOME_UNKNOWN",
            reason = "Playback not yet observed."
        )

        while (SystemClock.uptimeMillis() - start < timeoutMs) {
            val fgPkg = AgentAccessibilityService.currentForegroundPackage
            val nodes = UIHierarchyInspector.inspectCurrentHierarchy(forceRefresh = true)
            lastEvidence = evaluateNodes(expectedPackage, fgPkg, nodes)
            if (lastEvidence.isPlayingVerified) {
                return lastEvidence
            }
            try {
                Thread.sleep(150)
            } catch (_: InterruptedException) {
                break
            }
        }
        return lastEvidence
    }
}
