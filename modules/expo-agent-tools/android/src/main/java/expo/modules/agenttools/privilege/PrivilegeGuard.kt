package expo.modules.agenttools.privilege

import android.Manifest
import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.util.Log
import androidx.annotation.RequiresPermission

object PrivilegeGuard {
    private const val TAG = "PrivilegeGuard"

    data class PrivilegeCheckResult(
        val isPrivileged: Boolean,
        val canForceStop: Boolean,
        val userExplanation: String?,
        val fallbackIntent: Intent?
    )

    fun checkForceStopCapability(context: Context, targetPackage: String): PrivilegeCheckResult {
        val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
        val isDeviceOwner = dpm?.isDeviceOwnerApp(context.packageName) == true
        val isProfileOwner = dpm?.isProfileOwnerApp(context.packageName) == true

        if (isDeviceOwner || isProfileOwner) {
            return PrivilegeCheckResult(
                isPrivileged = true,
                canForceStop = true,
                userExplanation = null,
                fallbackIntent = null
            )
        }

        // Standard Android third-party apps cannot force-stop arbitrary apps.
        // Return clear, user-friendly explanation and provide fallback intent to App Settings.
        val fallbackIntent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.fromParts("package", targetPackage, null)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }

        val explanation = "Android doesn't allow ordinary apps to close or force-stop other applications without system privileges. You can swipe it away from Recents, or use App Info."

        return PrivilegeCheckResult(
            isPrivileged = false,
            canForceStop = false,
            userExplanation = explanation,
            fallbackIntent = fallbackIntent
        )
    }

    @SuppressLint("MissingPermission")
    @RequiresPermission(Manifest.permission.KILL_BACKGROUND_PROCESSES)
    fun executePrivilegedForceStop(context: Context, targetPackage: String): Boolean {
        return try {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            am?.killBackgroundProcesses(targetPackage)
            Log.i(TAG, "Requested killBackgroundProcesses for $targetPackage")
            true
        } catch (e: Exception) {
            Log.e(TAG, "Failed to kill process $targetPackage", e)
            false
        }
    }
}
