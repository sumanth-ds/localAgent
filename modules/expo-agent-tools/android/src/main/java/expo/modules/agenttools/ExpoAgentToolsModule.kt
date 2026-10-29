package expo.modules.agenttools

import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraManager
import android.os.BatteryManager
import android.provider.AlarmClock
import android.provider.CalendarContract
import android.provider.ContactsContract
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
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
                "create_calendar_event" -> {
                    val title = params.optString("title", "Event")
                    val intent = Intent(Intent.ACTION_INSERT).apply {
                        data = CalendarContract.Events.CONTENT_URI
                        putExtra(CalendarContract.Events.TITLE, title)
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    }
                    try {
                        context.startActivity(intent)
                        "{\"status\": \"success\", \"message\": \"Calendar event created for " + title + "\"}"
                    } catch (e: Exception) {
                        "{\"status\": \"error\", \"message\": \"Calendar unavailable: " + (e.message ?: "") + "\"}"
                    }
                }
                "search_contacts" -> {
                    val query = params.optString("query", "")
                    val contactsList = JSONArray()
                    try {
                        val uri = ContactsContract.CommonDataKinds.Phone.CONTENT_URI
                        val projection = arrayOf(
                            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                            ContactsContract.CommonDataKinds.Phone.NUMBER
                        )
                        val selection = "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ?"
                        val selectionArgs = arrayOf("%$query%")
                        val cursor = context.contentResolver.query(uri, projection, selection, selectionArgs, null)
                        cursor?.use {
                            val nameIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                            val numIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                            var count = 0
                            while (it.moveToNext() && count < 5) {
                                val c = JSONObject()
                                c.put("name", if (nameIdx >= 0) it.getString(nameIdx) else "Contact")
                                c.put("phone", if (numIdx >= 0) it.getString(numIdx) else "")
                                contactsList.put(c)
                                count++
                            }
                        }
                    } catch (_: Exception) {}
                    "{\"status\": \"success\", \"contacts\": $contactsList}"
                }
                "search_files" -> {
                    val query = params.optString("query", "")
                    val filesList = JSONArray()
                    try {
                        val externalDir = context.getExternalFilesDir(null)
                        externalDir?.listFiles()?.forEach { f ->
                            if (f.name.contains(query, ignoreCase = true)) {
                                val item = JSONObject()
                                item.put("name", f.name)
                                item.put("path", f.absolutePath)
                                item.put("sizeBytes", f.length())
                                filesList.put(item)
                            }
                        }
                    } catch (_: Exception) {}
                    "{\"status\": \"success\", \"files\": $filesList}"
                }
                "open_settings" -> {
                    val setting = params.optString("setting", "general")
                    val intent = when (setting.lowercase()) {
                        "wifi" -> Intent(Settings.ACTION_WIFI_SETTINGS)
                        "bluetooth" -> Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
                        "sound" -> Intent(Settings.ACTION_SOUND_SETTINGS)
                        "display" -> Intent(Settings.ACTION_DISPLAY_SETTINGS)
                        else -> Intent(Settings.ACTION_SETTINGS)
                    }.apply { flags = Intent.FLAG_ACTIVITY_NEW_TASK }
                    context.startActivity(intent)
                    "{\"status\": \"success\", \"message\": \"Opened settings: $setting\"}"
                }
                "open_app" -> {
                    val pkg = params.optString("packageName", "")
                    val pm = context.packageManager
                    val launchIntent = pm.getLaunchIntentForPackage(pkg)
                    if (launchIntent != null) {
                        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        context.startActivity(launchIntent)
                        "{\"status\": \"success\", \"message\": \"Launched app: $pkg\"}"
                    } else {
                        "{\"status\": \"error\", \"message\": \"App package not found on device: $pkg\"}"
                    }
                }
                else -> {
                    "{\"status\": \"error\", \"message\": \"Unknown native tool: " + toolName + "\"}"
                }
            }
        }

        Function("getAvailableTools") {
            listOf(
                "set_alarm",
                "get_battery",
                "toggle_torch",
                "create_calendar_event",
                "search_contacts",
                "search_files",
                "open_settings",
                "open_app"
            )
        }
    }
}
