package expo.modules.agenttools.executor

import expo.modules.agenttools.accessibility.AccessibilityBridgeProvider

object NavigationController {
    fun goBack(): Boolean = AccessibilityBridgeProvider.bridge.executeGlobalNavigation("BACK")
    fun goHome(): Boolean = AccessibilityBridgeProvider.bridge.executeGlobalNavigation("HOME")
    fun showRecents(): Boolean = AccessibilityBridgeProvider.bridge.executeGlobalNavigation("RECENTS")
    fun openNotifications(): Boolean = AccessibilityBridgeProvider.bridge.executeGlobalNavigation("NOTIFICATIONS")
    fun openQuickSettings(): Boolean = AccessibilityBridgeProvider.bridge.executeGlobalNavigation("QUICK_SETTINGS")
}
