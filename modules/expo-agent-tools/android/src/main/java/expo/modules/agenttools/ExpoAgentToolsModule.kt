package expo.modules.agenttools

import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraManager
import android.os.BatteryManager
import android.provider.AlarmClock
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

class ExpoAgentToolsModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("ExpoAgentTools")

        AsyncFunction("executeTool") { toolName: String, paramsJson: String ->
            val context = appContext.reactContext ?: return@AsyncFunction "{\"error\": \"No Context\"}"
            val params = JSONObject(paramsJson)
            
            when (toolName) {
                "set_alarm" -> {
                    val hour = params.optInt("hour", 7)
                    val minutes = params.optInt("minutes", 0)
                    val message = params.optString("label", "AI Voice Alarm")
                    
                    val intent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
                        putExtra(AlarmClock.EXTRA_HOUR, hour)
                        putExtra(AlarmClock.EXTRA_MINUTES, minutes)
                        putExtra(AlarmClock.EXTRA_MESSAGE, message)
                        putExtra(AlarmClock.EXTRA_SKIP_UI, true)
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    }
                    context.startActivity(intent)
                    "{\"status\": \"success\", \"message\": \"Alarm set for " + hour + ":" + minutes + "\"}"
                }
                "get_battery" -> {
                    val bm = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
                    val level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
                    val isCharging = bm.isCharging
                    "{\"batteryLevel\": " + level + ", \"isCharging\": " + isCharging + "}"
                }
                "toggle_torch" -> {
                    val state = params.optBoolean("enabled", true)
                    val camManager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
                    val cameraId = camManager.cameraIdList[0]
                    camManager.setTorchMode(cameraId, state)
                    "{\"status\": \"success\", \"torchEnabled\": " + state + "}"
                }
                else -> {
                    "{\"status\": \"error\", \"message\": \"Unknown native tool: " + toolName + "\"}"
                }
            }
        }

        Function("getAvailableTools") {
            listOf("set_alarm", "get_battery", "toggle_torch")
        }
    }
}
