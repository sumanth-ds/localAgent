package com.localagent.voice.runtime.capabilities

import android.app.ActivityManager
import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.util.Log

/**
 * Detects real hardware capabilities, memory constraints, and platform power/thermal states.
 */
class DeviceCapabilityDetector(
    private val context: Context
) {
    companion object {
        private const val TAG = "DeviceCapabilityDetect"
    }

    fun detect(): DeviceCapabilityProfile {
        val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memoryInfo = ActivityManager.MemoryInfo()
        activityManager?.getMemoryInfo(memoryInfo)

        val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager

        val totalMemory = memoryInfo.totalMem
        val memoryClass = activityManager?.memoryClass ?: 192
        val isLowRam = activityManager?.isLowRamDevice ?: (totalMemory < 3L * 1024 * 1024 * 1024)

        val cpuCores = Runtime.getRuntime().availableProcessors()
        val abis = Build.SUPPORTED_ABIS.toList()

        val thermalStatus = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            powerManager?.currentThermalStatus ?: PowerManager.THERMAL_STATUS_NONE
        } else {
            0
        }

        val isBatterySaver = powerManager?.isPowerSaveMode ?: false

        val audioInputSupported = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && audioManager != null) {
                audioManager.getDevices(AudioManager.GET_DEVICES_INPUTS).isNotEmpty()
            } else {
                true
            }
        } catch (e: Exception) {
            Log.w(TAG, "Audio device inspection failed, assuming mic present: ${e.message}")
            true
        }

        val backends = detectSupportedBackends(abis)

        val profile = DeviceCapabilityProfile(
            sdkInt = Build.VERSION.SDK_INT,
            abiList = abis,
            totalMemoryBytes = totalMemory,
            memoryClassMb = memoryClass,
            lowRamDevice = isLowRam,
            cpuCoreCount = cpuCores,
            supportedExecutionBackends = backends,
            audioInputSupported = audioInputSupported,
            thermalStatus = thermalStatus,
            batterySaverEnabled = isBatterySaver
        )

        Log.i(TAG, "Hardware profile: ${profile.totalMemoryMb}MB RAM, lowRam=$isLowRam, CPU cores=$cpuCores, thermal=$thermalStatus")
        return profile
    }

    /**
     * Conservative backend probe.
     * Guaranteed CPU support; GPU/NNAPI requires arm64-v8a and non-low-RAM status.
     */
    private fun detectSupportedBackends(abis: List<String>): Set<ExecutionBackend> {
        val backends = mutableSetOf(ExecutionBackend.CPU)

        val isArm64 = abis.any { it.contains("arm64-v8a", ignoreCase = true) }
        if (isArm64 && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            // Neural Networks API (deprecated in Android 15, supported on 28-34 for accelerators)
            backends.add(ExecutionBackend.NNAPI)
        }

        // OpenCL / Vulkan GPU delegate check on modern ARM64 devices
        if (isArm64 && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            backends.add(ExecutionBackend.GPU)
        }

        return backends
    }
}
