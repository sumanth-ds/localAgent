package expo.modules.agenttools.executor

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log

object SettingsController {
    private const val TAG = "SettingsController"

    data class SettingsResult(
        val success: Boolean,
        val category: String,
        val message: String
    )

    fun openSettings(context: Context, category: String, targetPackage: String? = null): SettingsResult {
        val cleanCat = category.trim().lowercase()
        val intent = when (cleanCat) {
            "wifi" -> Intent(Settings.ACTION_WIFI_SETTINGS)
            "bluetooth" -> Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
            "hotspot", "tethering" -> Intent("android.settings.TETHER_SETTINGS")
            "mobile_data", "cellular", "data", "network" -> Intent(Settings.ACTION_DATA_ROAMING_SETTINGS)
            "location" -> Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
            "accessibility" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
            "notifications", "notification" -> {
                if (!targetPackage.isNullOrEmpty() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                        putExtra(Settings.EXTRA_APP_PACKAGE, targetPackage)
                    }
                } else {
                    Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)
                }
            }
            "app_settings", "permission", "permissions" -> {
                val pkg = if (!targetPackage.isNullOrEmpty()) targetPackage else context.packageName
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.fromParts("package", pkg, null)
                }
            }
            "display" -> Intent(Settings.ACTION_DISPLAY_SETTINGS)
            "sound" -> Intent(Settings.ACTION_SOUND_SETTINGS)
            "date" -> Intent(Settings.ACTION_DATE_SETTINGS)
            else -> Intent(Settings.ACTION_SETTINGS)
        }

        return try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            Log.i(TAG, "Opened settings category: $cleanCat")
            SettingsResult(true, cleanCat, "Opened $cleanCat settings")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to open settings category $cleanCat", e)
            SettingsResult(false, cleanCat, "Error opening $cleanCat settings: ${e.message}")
        }
    }
}
