package expo.modules.agenttools.executor

import android.accessibilityservice.AccessibilityService
import android.util.Log
import expo.modules.agenttools.accessibility.AgentAccessibilityService

object NavigationController {
    private const val TAG = "NavigationController"

    fun goBack(): Boolean {
        val service = AgentAccessibilityService.instance
        if (service == null) {
            Log.w(TAG, "Cannot navigate BACK: AccessibilityService not connected")
            return false
        }
        return service.executeGlobal(AccessibilityService.GLOBAL_ACTION_BACK)
    }

    fun goHome(): Boolean {
        val service = AgentAccessibilityService.instance
        if (service == null) {
            Log.w(TAG, "Cannot navigate HOME: AccessibilityService not connected")
            return false
        }
        return service.executeGlobal(AccessibilityService.GLOBAL_ACTION_HOME)
    }

    fun showRecents(): Boolean {
        val service = AgentAccessibilityService.instance
        if (service == null) {
            Log.w(TAG, "Cannot open RECENTS: AccessibilityService not connected")
            return false
        }
        return service.executeGlobal(AccessibilityService.GLOBAL_ACTION_RECENTS)
    }

    fun openNotifications(): Boolean {
        val service = AgentAccessibilityService.instance
        if (service == null) {
            Log.w(TAG, "Cannot open NOTIFICATIONS: AccessibilityService not connected")
            return false
        }
        return service.executeGlobal(AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS)
    }

    fun openQuickSettings(): Boolean {
        val service = AgentAccessibilityService.instance
        if (service == null) {
            Log.w(TAG, "Cannot open QUICK SETTINGS: AccessibilityService not connected")
            return false
        }
        return service.executeGlobal(AccessibilityService.GLOBAL_ACTION_QUICK_SETTINGS)
    }
}
