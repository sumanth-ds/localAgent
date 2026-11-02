package expo.modules.agenttools.executor

import android.content.Context
import android.content.Intent
import android.util.Log

object AppLauncher {
    private const val TAG = "AppLauncher"

    data class LaunchResult(
        val success: Boolean,
        val packageName: String,
        val message: String
    )

    fun launchPackage(context: Context, packageName: String): LaunchResult {
        return try {
            val pm = context.packageManager
            val intent = pm.getLaunchIntentForPackage(packageName)
            if (intent == null) {
                return LaunchResult(false, packageName, "No launchable activity found for $packageName")
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
            context.startActivity(intent)
            Log.i(TAG, "Successfully launched activity for package: $packageName")
            LaunchResult(true, packageName, "Launched $packageName")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to launch package $packageName", e)
            LaunchResult(false, packageName, "Error launching $packageName: ${e.message}")
        }
    }
}
