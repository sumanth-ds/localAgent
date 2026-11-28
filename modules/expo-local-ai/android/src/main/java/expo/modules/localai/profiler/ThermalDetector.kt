package expo.modules.localai.profiler

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager

enum class ThermalStatus {
    UNKNOWN,
    NORMAL,
    LIGHT,
    MODERATE,
    SEVERE,
    CRITICAL,
    EMERGENCY,
    SHUTDOWN
}

data class ThermalCapabilities(
    val status: ThermalStatus,
    val supported: Boolean
) {
    fun toMap(): Map<String, Any?> = mapOf(
        "status" to status.name,
        "supported" to supported
    )
}

data class BatteryCapabilities(
    val levelPercent: Int?,
    val isCharging: Boolean?,
    val isPowerSaveMode: Boolean?
) {
    fun toMap(): Map<String, Any?> = mapOf(
        "levelPercent" to levelPercent,
        "isCharging" to isCharging,
        "isPowerSaveMode" to isPowerSaveMode
    )
}

object ThermalDetector {
    fun detectThermal(context: Context): ThermalCapabilities {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return ThermalCapabilities(status = ThermalStatus.UNKNOWN, supported = false)
        }
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
            ?: return ThermalCapabilities(status = ThermalStatus.UNKNOWN, supported = false)

        val mapped = mapAndroidThermalStatus(pm.currentThermalStatus)
        return ThermalCapabilities(status = mapped, supported = true)
    }

    internal fun mapAndroidThermalStatus(androidStatus: Int): ThermalStatus {
        return when (androidStatus) {
            PowerManager.THERMAL_STATUS_NONE -> ThermalStatus.NORMAL
            PowerManager.THERMAL_STATUS_LIGHT -> ThermalStatus.LIGHT
            PowerManager.THERMAL_STATUS_MODERATE -> ThermalStatus.MODERATE
            PowerManager.THERMAL_STATUS_SEVERE -> ThermalStatus.SEVERE
            PowerManager.THERMAL_STATUS_CRITICAL -> ThermalStatus.CRITICAL
            PowerManager.THERMAL_STATUS_EMERGENCY -> ThermalStatus.EMERGENCY
            PowerManager.THERMAL_STATUS_SHUTDOWN -> ThermalStatus.SHUTDOWN
            else -> ThermalStatus.UNKNOWN
        }
    }

    fun detectBattery(context: Context): BatteryCapabilities {
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val bm = context.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager

        val level = bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
            ?.takeIf { it in 0..100 }

        val batteryIntent = try {
            context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        } catch (_: Throwable) {
            null
        }

        val status = batteryIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val isCharging = when (status) {
            BatteryManager.BATTERY_STATUS_CHARGING,
            BatteryManager.BATTERY_STATUS_FULL -> true
            BatteryManager.BATTERY_STATUS_DISCHARGING,
            BatteryManager.BATTERY_STATUS_NOT_CHARGING -> false
            else -> null
        }

        return BatteryCapabilities(
            levelPercent = level,
            isCharging = isCharging,
            isPowerSaveMode = pm?.isPowerSaveMode
        )
    }
}
