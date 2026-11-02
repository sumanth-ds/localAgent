package expo.modules.agenttools.executor

import android.os.SystemClock
import android.util.Log
import expo.modules.agenttools.accessibility.AgentAccessibilityService

object ActionVerifier {
    private const val TAG = "ActionVerifier"

    fun verifyAppLaunched(targetPackage: String, timeoutMs: Long = 1200L): Boolean {
        val start = SystemClock.uptimeMillis()
        while (SystemClock.uptimeMillis() - start < timeoutMs) {
            val fg = AgentAccessibilityService.currentForegroundPackage
            if (fg.equals(targetPackage, ignoreCase = true)) {
                Log.d(TAG, "Verified package in foreground: $fg")
                return true
            }
            try {
                Thread.sleep(80)
            } catch (_: InterruptedException) {
                break
            }
        }
        // If accessibility service is not running, we cannot verify via a11y,
        // so return false or warn rather than faking 100% certainty.
        return false
    }
}
