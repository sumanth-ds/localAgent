package expo.modules.agenttools.executor

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.agenttools.accessibility.AgentAccessibilityService
import org.json.JSONObject

object PermissionController {

    fun checkDeviceAutomationPermissions(context: Context): JSONObject {
        val a11yEnabled = AgentAccessibilityService.isServiceRunning
        val canDrawOverlays = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(context)
        } else true

        return JSONObject().apply {
            put("accessibilityServiceEnabled", a11yEnabled)
            put("canDrawOverlays", canDrawOverlays)
            put("allEssentialGranted", a11yEnabled)
        }
    }

    fun openAccessibilitySettings(context: Context): Boolean {
        return try {
            val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            true
        } catch (e: Exception) {
            false
        }
    }
}
