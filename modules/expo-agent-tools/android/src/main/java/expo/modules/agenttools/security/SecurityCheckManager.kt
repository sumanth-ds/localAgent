package expo.modules.agenttools.security

import android.content.Context
import android.os.Build
import android.os.Debug
import expo.modules.agenttools.BiometricSecurityManager
import org.json.JSONObject
import java.io.File

object SecurityCheckManager {

    private val SU_PATHS = arrayOf(
        "/system/app/Superuser.apk",
        "/sbin/su",
        "/system/bin/su",
        "/system/xbin/su",
        "/data/local/xbin/su",
        "/data/local/bin/su",
        "/system/sd/xbin/su",
        "/system/bin/failsafe/su",
        "/data/local/su"
    )

    fun isDebuggerAttached(): Boolean {
        return Debug.isDebuggerConnected() || Debug.waitingForDebugger()
    }

    fun isDeviceRooted(): Boolean {
        // 1. Check test-keys in build tags
        val buildTags = Build.TAGS
        if (buildTags != null && buildTags.contains("test-keys")) {
            return true
        }

        // 2. Check existence of su binaries
        for (path in SU_PATHS) {
            try {
                if (File(path).exists()) {
                    return true
                }
            } catch (_: Exception) {
                // Ignore permission or file check failures
            }
        }
        return false
    }

    fun isEmulator(): Boolean {
        return (Build.FINGERPRINT.startsWith("generic")
                || Build.FINGERPRINT.startsWith("unknown")
                || Build.MODEL.contains("google_sdk")
                || Build.MODEL.contains("Emulator")
                || Build.MODEL.contains("Android SDK built for x86")
                || Build.MANUFACTURER.contains("Genymotion")
                || (Build.BRAND.startsWith("generic") && Build.DEVICE.startsWith("generic"))
                || "google_sdk" == Build.PRODUCT
                || Build.HARDWARE.contains("goldfish")
                || Build.HARDWARE.contains("ranchu"))
    }

    fun getSecurityReport(context: Context): String {
        val isHardwareBacked = BiometricSecurityManager.isHardwareBackedKey()
        val isLocked = BiometricSecurityManager.isAppLocked
        val isRooted = isDeviceRooted()
        val isDebugger = isDebuggerAttached()
        val isEmu = isEmulator()

        return JSONObject().apply {
            put("status", "ok")
            put("isDebuggerAttached", isDebugger)
            put("isRooted", isRooted)
            put("isEmulator", isEmu)
            put("isAppLocked", isLocked)
            put("isHardwareBackedKeyStore", isHardwareBacked)
            put("tamperAlertLevel", if (isDebugger || isRooted) "ELEVATED" else "NORMAL")
            put("timestamp", System.currentTimeMillis())
        }.toString()
    }
}
