package com.localagent.voice.models

import android.app.ActivityManager
import android.content.Context
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.PowerManager
import android.os.StatFs
import android.util.Log

/**
 * Evaluates device hardware capabilities and recommends compatible local model profiles.
 */
class ModelCompatibilityChecker(
    private val context: Context
) {
    companion object {
        private const val TAG = "ModelCompatibility"
    }

    enum class DeviceTier {
        LOW_MEMORY,   // < 4GB RAM: Small quantized model, short context
        MID_RANGE,    // 4GB - 8GB RAM: Medium quantized model
        HIGH_PERF     // > 8GB RAM: High capacity model if thermals allow
    }

    data class DeviceCapabilityProfile(
        val apiLevel: Int,
        val cpuArchitecture: String,
        val cpuCores: Int,
        val totalMemoryMb: Long,
        val availableMemoryMb: Long,
        val availableStorageMb: Long,
        val isThermalThrottling: Boolean,
        val batteryPercentage: Int,
        val recommendedTier: DeviceTier
    )

    fun evaluateCapabilities(): DeviceCapabilityProfile {
        val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        activityManager?.getMemoryInfo(memInfo)

        val totalMemMb = memInfo.totalMem / (1024 * 1024)
        val availMemMb = memInfo.availMem / (1024 * 1024)

        val statFs = StatFs(Environment.getDataDirectory().path)
        val availStorageMb = (statFs.availableBlocksLong * statFs.blockSizeLong) / (1024 * 1024)

        val cpuCores = Runtime.getRuntime().availableProcessors()
        val arch = Build.SUPPORTED_ABIS.firstOrNull() ?: "arm64-v8a"

        val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val isThermalThrottling = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val status = powerManager?.currentThermalStatus ?: PowerManager.THERMAL_STATUS_NONE
            status >= PowerManager.THERMAL_STATUS_SEVERE
        } else {
            false
        }

        val batteryManager = context.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
        val batteryPercent = batteryManager?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: 100

        val tier = when {
            totalMemMb < 4000 -> DeviceTier.LOW_MEMORY
            totalMemMb < 8000 -> DeviceTier.MID_RANGE
            else -> DeviceTier.HIGH_PERF
        }

        val profile = DeviceCapabilityProfile(
            apiLevel = Build.VERSION.SDK_INT,
            cpuArchitecture = arch,
            cpuCores = cpuCores,
            totalMemoryMb = totalMemMb,
            availableMemoryMb = availMemMb,
            availableStorageMb = availStorageMb,
            isThermalThrottling = isThermalThrottling,
            batteryPercentage = batteryPercent,
            recommendedTier = tier
        )

        Log.i(TAG, "Device capability profile evaluated: tier=${tier.name}, totalMem=${totalMemMb}MB, availMem=${availMemMb}MB")
        return profile
    }
}
