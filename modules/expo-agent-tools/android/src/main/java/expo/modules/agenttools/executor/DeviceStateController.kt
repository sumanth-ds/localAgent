package expo.modules.agenttools.executor

import android.content.Context
import android.os.PowerManager
import android.provider.Settings
import expo.modules.agenttools.accessibility.AgentAccessibilityService
import org.json.JSONObject

object DeviceStateController {

    fun isAccessibilityServiceEnabled(context: Context): Boolean {
        return AgentAccessibilityService.isServiceRunning
    }

    fun isScreenInteractive(context: Context): Boolean {
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        return pm?.isInteractive ?: true
    }

    fun getDeviceState(context: Context): JSONObject {
        return JSONObject().apply {
            put("foregroundPackage", AgentAccessibilityService.currentForegroundPackage)
            put("foregroundActivity", AgentAccessibilityService.currentActivityName)
            put("isAccessibilityRunning", AgentAccessibilityService.isServiceRunning)
            put("isScreenInteractive", isScreenInteractive(context))
        }
    }
}
