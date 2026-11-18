package expo.modules.agenttools.testing

import expo.modules.agenttools.accessibility.AgentAccessibilityService

/**
 * Test hook for the accessibility foreground state.
 *
 * The service is the only production writer of `currentForegroundPackage` and
 * `currentActivityName`, so tests seed the backing fields directly instead of
 * widening the public API purely for testability.
 */
internal object AccessibilityStateTestHook {

    fun setForeground(packageName: String, activityName: String = "") {
        set("currentForegroundPackage", packageName)
        set("currentActivityName", activityName)
    }

    fun reset() = setForeground("", "")

    private fun set(field: String, value: String) {
        AgentAccessibilityService::class.java
            .getDeclaredField(field)
            .apply { isAccessible = true }
            .set(null, value)
    }
}
