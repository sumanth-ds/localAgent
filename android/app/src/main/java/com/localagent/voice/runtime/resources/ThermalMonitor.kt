package com.localagent.voice.runtime.resources

import android.content.Context
import android.os.Build
import android.os.PowerManager
import android.util.Log

/**
 * Monitors system thermal state via Android PowerManager.
 * Emits continuous thermal status changes to drive workload and model adaptation.
 */
class ThermalMonitor(
    private val context: Context,
    private val onThermalChanged: (ThermalLevel) -> Unit
) {
    companion object {
        private const val TAG = "ThermalMonitor"
    }

    enum class ThermalLevel {
        NONE,
        LIGHT,
        MODERATE,
        SEVERE,
        CRITICAL,
        EMERGENCY
    }

    private val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
    private var isListening = false

    private val thermalListener by lazy {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            PowerManager.OnThermalStatusChangedListener { status ->
                val level = mapThermalStatus(status)
                Log.i(TAG, "Thermal status changed: status=$status -> level=${level.name}")
                onThermalChanged(level)
            }
        } else {
            null
        }
    }

    fun start() {
        if (isListening) return

        val currentLevel = getCurrentLevel()
        onThermalChanged(currentLevel)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && powerManager != null && thermalListener != null) {
            try {
                powerManager.addThermalStatusListener(thermalListener as PowerManager.OnThermalStatusChangedListener)
                isListening = true
                Log.d(TAG, "Registered OnThermalStatusChangedListener")
            } catch (e: Exception) {
                Log.w(TAG, "Failed to register thermal listener: ${e.message}")
            }
        }
    }

    fun stop() {
        if (!isListening) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && powerManager != null && thermalListener != null) {
            try {
                powerManager.removeThermalStatusListener(thermalListener as PowerManager.OnThermalStatusChangedListener)
                isListening = false
                Log.d(TAG, "Unregistered OnThermalStatusChangedListener")
            } catch (e: Exception) {
                Log.w(TAG, "Failed to unregister thermal listener: ${e.message}")
            }
        }
    }

    fun getCurrentLevel(): ThermalLevel {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && powerManager != null) {
            return mapThermalStatus(powerManager.currentThermalStatus)
        }
        return ThermalLevel.NONE
    }

    private fun mapThermalStatus(status: Int): ThermalLevel {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            when (status) {
                PowerManager.THERMAL_STATUS_NONE -> ThermalLevel.NONE
                PowerManager.THERMAL_STATUS_LIGHT -> ThermalLevel.LIGHT
                PowerManager.THERMAL_STATUS_MODERATE -> ThermalLevel.MODERATE
                PowerManager.THERMAL_STATUS_SEVERE -> ThermalLevel.SEVERE
                PowerManager.THERMAL_STATUS_CRITICAL -> ThermalLevel.CRITICAL
                PowerManager.THERMAL_STATUS_EMERGENCY,
                PowerManager.THERMAL_STATUS_SHUTDOWN -> ThermalLevel.EMERGENCY
                else -> ThermalLevel.NONE
            }
        } else {
            ThermalLevel.NONE
        }
    }
}
