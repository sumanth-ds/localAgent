package expo.modules.agenttools.testing

import expo.modules.agenttools.accessibility.AgentAccessibilityService
import io.mockk.mockk

/**
 * Test hook for the accessibility foreground state (Direct flavor only).
 */
internal object AccessibilityStateTestHook {

    fun setForeground(packageName: String, activityName: String = "") {
        setInstance(if (packageName.isNotBlank()) mockk(relaxed = true) else null)
        set("currentForegroundPackage", packageName)
        set("currentActivityName", activityName)
    }

    fun reset() {
        set("currentForegroundPackage", "")
        set("currentActivityName", "")
        setInstance(null)
    }

    private fun set(field: String, value: String) {
        AgentAccessibilityService::class.java
            .getDeclaredField(field)
            .apply { isAccessible = true }
            .set(null, value)
    }

    private fun setInstance(service: AgentAccessibilityService?) {
        AgentAccessibilityService::class.java
            .getDeclaredField("instance")
            .apply { isAccessible = true }
            .set(null, service)
    }
}
