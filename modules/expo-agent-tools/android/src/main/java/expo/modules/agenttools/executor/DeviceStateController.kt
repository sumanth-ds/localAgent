package expo.modules.agenttools.executor

import android.content.Context
import android.os.PowerManager
import expo.modules.agenttools.accessibility.AccessibilityBridgeProvider
import expo.modules.agenttools.accessibility.ForegroundContext
import org.json.JSONObject

object DeviceStateController {

    fun isAccessibilityServiceEnabled(context: Context): Boolean {
        return AccessibilityBridgeProvider.bridge.isAvailable()
    }

    fun isScreenInteractive(context: Context): Boolean {
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        return pm?.isInteractive ?: true
    }

    fun getDeviceState(context: Context): JSONObject {
        val bridge = AccessibilityBridgeProvider.bridge
        val fgContext = bridge.getForegroundContext()
        val fgPkg = (fgContext as? ForegroundContext.Available)?.packageName ?: ""
        val fgAct = (fgContext as? ForegroundContext.Available)?.activityName ?: ""

        return JSONObject().apply {
            put("distributionProfile", bridge.getDistributionProfile())
            put("foregroundPackage", fgPkg)
            put("foregroundActivity", fgAct)
            put("foregroundContextStatus", if (fgContext is ForegroundContext.Available) "AVAILABLE" else "UNAVAILABLE")
            put("isAccessibilityRunning", bridge.isAvailable())
            put("isScreenInteractive", isScreenInteractive(context))
        }
    }
}
