package expo.modules.agenttools.executor

import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import expo.modules.agenttools.accessibility.AccessibilityBridgeProvider
import org.json.JSONObject

object PermissionController {

    fun checkDeviceAutomationPermissions(context: Context): JSONObject {
        val bridge = AccessibilityBridgeProvider.bridge
        val a11yEnabled = bridge.isAvailable()
        val canDrawOverlays = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(context)
        } else true

        return JSONObject().apply {
            put("distributionProfile", bridge.getDistributionProfile())
            put("accessibilityServiceEnabled", a11yEnabled)
            put("canDrawOverlays", canDrawOverlays)
            put("allEssentialGranted", if (bridge.getDistributionProfile() == "play") canDrawOverlays else a11yEnabled)
        }
    }

    fun openAccessibilitySettings(context: Context): Boolean {
        return try {
            val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }
}
