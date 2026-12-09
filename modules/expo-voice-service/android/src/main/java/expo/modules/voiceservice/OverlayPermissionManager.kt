package expo.modules.voiceservice

import android.Manifest
import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat

data class OverlayDiagnostics(
    val overlayPermissionGranted: Boolean,
    val overlayVisible: Boolean,
    val recordAudioGranted: Boolean,
    val postNotificationsGranted: Boolean,
    val appInForeground: Boolean
) {
    fun toMap(): Map<String, Any> = mapOf(
        "overlayPermissionGranted" to overlayPermissionGranted,
        "overlayVisible" to overlayVisible,
        "recordAudioGranted" to recordAudioGranted,
        "postNotificationsGranted" to postNotificationsGranted,
        "appInForeground" to appInForeground
    )
}

object OverlayPermissionManager {
    @Volatile
    var isOverlayVisible: Boolean = false
        internal set

    fun canDrawOverlays(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(context)
        } else {
            true
        }
    }

    fun hasRecordAudioPermission(context: Context): Boolean {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun hasPostNotificationsPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    fun isAppInForeground(context: Context): Boolean {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return false
        val processes = am.runningAppProcesses ?: return false
        val pkg = context.packageName
        return processes.any { proc ->
            proc.processName == pkg &&
                proc.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
        }
    }

    fun getDiagnostics(context: Context): OverlayDiagnostics {
        return OverlayDiagnostics(
            overlayPermissionGranted = canDrawOverlays(context),
            overlayVisible = isOverlayVisible,
            recordAudioGranted = hasRecordAudioPermission(context),
            postNotificationsGranted = hasPostNotificationsPermission(context),
            appInForeground = isAppInForeground(context)
        )
    }

    fun openOverlayPermissionSettings(context: Context): Boolean {
        return try {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:${context.packageName}")
                )
            } else {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }
}
