package expo.modules.agenttools

import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraManager
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.provider.AlarmClock
import android.provider.CalendarContract
import android.provider.ContactsContract
import android.provider.MediaStore
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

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
                    val query = params.optString("query", "").trim()
                    val contactsList = JSONArray()
                    try {
                        val uri = ContactsContract.CommonDataKinds.Phone.CONTENT_URI
                        val projection = arrayOf(
                            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                            ContactsContract.CommonDataKinds.Phone.NUMBER
                        )
                        val selection = if (query.isNotEmpty()) {
                            "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ? OR ${ContactsContract.CommonDataKinds.Phone.NUMBER} LIKE ?"
                        } else null
                        val selectionArgs = if (query.isNotEmpty()) arrayOf("%$query%", "%$query%") else null
                        val sortOrder = "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} ASC"
                        val cursor = context.contentResolver.query(uri, projection, selection, selectionArgs, sortOrder)
                        cursor?.use {
                            val nameIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                            val numIdx = it.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                            var count = 0
                            val seen = HashSet<String>()
                            while (it.moveToNext() && count < 10) {
                                val name = if (nameIdx >= 0) it.getString(nameIdx) ?: "Contact" else "Contact"
                                val phone = if (numIdx >= 0) it.getString(numIdx) ?: "" else ""
                                val key = "$name:$phone"
                                if (!seen.contains(key)) {
                                    seen.add(key)
                                    val c = JSONObject()
                                    c.put("name", name)
                                    c.put("phone", phone)
                                    contactsList.put(c)
                                    count++
                                }
                            }
                        }
                    } catch (e: Exception) {
                        return@AsyncFunction "{\"status\": \"error\", \"message\": \"${e.message}\", \"contacts\": []}"
                    }
                    "{\"status\": \"success\", \"contacts\": $contactsList}"
                }
                "search_files" -> {
                    val query = params.optString("query", "").trim()
                    val fileType = params.optString("fileType", "").lowercase().trim()
                    val filesList = JSONArray()
                    val seenPaths = HashSet<String>()

                    // 1. Query MediaStore for Documents, Downloads, Media
                    try {
                        val mediaUri = MediaStore.Files.getContentUri("external")
                        val projection = arrayOf(
                            MediaStore.Files.FileColumns.DISPLAY_NAME,
                            MediaStore.Files.FileColumns.DATA,
                            MediaStore.Files.FileColumns.SIZE
                        )
                        var selection = ""
                        val argsList = mutableListOf<String>()
                        if (query.isNotEmpty()) {
                            selection = "${MediaStore.Files.FileColumns.DISPLAY_NAME} LIKE ?"
                            argsList.add("%$query%")
                        }
                        val sortOrder = "${MediaStore.Files.FileColumns.DATE_MODIFIED} DESC"
                        val cursor = context.contentResolver.query(
                            mediaUri,
                            projection,
                            if (selection.isNotEmpty()) selection else null,
                            if (argsList.isNotEmpty()) argsList.toTypedArray() else null,
                            sortOrder
                        )
                        cursor?.use {
                            val nameIdx = it.getColumnIndex(MediaStore.Files.FileColumns.DISPLAY_NAME)
                            val pathIdx = it.getColumnIndex(MediaStore.Files.FileColumns.DATA)
                            val sizeIdx = it.getColumnIndex(MediaStore.Files.FileColumns.SIZE)
                            var count = 0
                            while (it.moveToNext() && count < 15) {
                                val name = if (nameIdx >= 0) it.getString(nameIdx) ?: "" else ""
                                val path = if (pathIdx >= 0) it.getString(pathIdx) ?: "" else ""
                                val size = if (sizeIdx >= 0) it.getLong(sizeIdx) else 0L
                                if (path.isNotEmpty() && !seenPaths.contains(path)) {
                                    seenPaths.add(path)
                                    val item = JSONObject()
                                    item.put("name", name)
                                    item.put("path", path)
                                    item.put("sizeBytes", size)
                                    filesList.put(item)
                                    count++
                                }
                            }
                        }
                    } catch (_: Exception) {}

                    // 2. Scan standard user directories: Downloads and Documents
                    val publicDirs = listOf(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS),
                        context.getExternalFilesDir(null)
                    )

                    for (dir in publicDirs) {
                        try {
                            if (dir != null && dir.exists() && dir.isDirectory) {
                                dir.listFiles()?.forEach { f ->
                                    if (!f.isDirectory && !seenPaths.contains(f.absolutePath)) {
                                        val matchesQuery = query.isEmpty() || f.name.contains(query, ignoreCase = true)
                                        val matchesType = fileType.isEmpty() || f.name.lowercase().endsWith(".$fileType")
                                        if (matchesQuery && matchesType) {
                                            seenPaths.add(f.absolutePath)
                                            val item = JSONObject()
                                            item.put("name", f.name)
                                            item.put("path", f.absolutePath)
                                            item.put("sizeBytes", f.length())
                                            filesList.put(item)
                                        }
                                    }
                                }
                            }
                        } catch (_: Exception) {}
                    }
                    "{\"status\": \"success\", \"files\": $filesList}"
                }
                "open_settings" -> {
                    val setting = params.optString("setting", "general").lowercase().trim()
                    val intent = when (setting) {
                        "wifi" -> {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                                Intent(Settings.Panel.ACTION_WIFI)
                            } else {
                                Intent(Settings.ACTION_WIFI_SETTINGS)
                            }
                        }
                        "hotspot", "tethering" -> {
                            Intent("android.settings.TETHER_SETTINGS")
                        }
                        "mobile_data", "mobile_net", "cellular", "data", "internet" -> {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                                Intent(Settings.Panel.ACTION_INTERNET_CONNECTIVITY)
                            } else {
                                Intent(Settings.ACTION_NETWORK_OPERATOR_SETTINGS)
                            }
                        }
                        "bluetooth" -> Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
                        "sound", "volume" -> Intent(Settings.ACTION_SOUND_SETTINGS)
                        "display", "brightness" -> Intent(Settings.ACTION_DISPLAY_SETTINGS)
                        "notifications", "notification" -> Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
                        "apps", "applications" -> Intent(Settings.ACTION_APPLICATION_SETTINGS)
                        else -> Intent(Settings.ACTION_SETTINGS)
                    }.apply { flags = Intent.FLAG_ACTIVITY_NEW_TASK }

                    try {
                        context.startActivity(intent)
                        "{\"status\": \"success\", \"message\": \"Opened $setting controls\"}"
                    } catch (e: Exception) {
                        try {
                            val generalIntent = Intent(Settings.ACTION_SETTINGS).apply { flags = Intent.FLAG_ACTIVITY_NEW_TASK }
                            context.startActivity(generalIntent)
                            "{\"status\": \"success\", \"message\": \"Opened device settings\"}"
                        } catch (e2: Exception) {
                            "{\"status\": \"error\", \"message\": \"${e.message}\"}"
                        }
                    }
                }
                "is_app_installed" -> {
                    val pkg = params.optString("packageName", "").trim()
                    val installed = try {
                        context.packageManager.getPackageInfo(pkg, 0)
                        true
                    } catch (_: Exception) {
                        false
                    }
                    "{\"status\": \"success\", \"isInstalled\": $installed}"
                }
                "get_notifications" -> {
                    val isConnected = AgentNotificationListener.isConnected()
                    val notifs = AgentNotificationListener.getActiveNotificationsList()
                    "{\"status\": \"success\", \"isListenerConnected\": $isConnected, \"notifications\": $notifs}"
                }
                "reply_notification" -> {
                    val key = params.optString("key", "")
                    val reply = params.optString("reply", "")
                    val success = AgentNotificationListener.sendDirectReply(key, reply)
                    "{\"status\": \"success\", \"replied\": $success}"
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
                "is_app_installed",
                "get_notifications",
                "reply_notification",
                "open_app"
            )
        }
    }
}
