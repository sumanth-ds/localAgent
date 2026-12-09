package com.localagent.voice.runtime.resources

import android.app.ActivityManager
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.res.Configuration
import android.util.Log

/**
 * Manages runtime memory budgets and responds to system memory trimming notifications.
 */
class MemoryBudgetManager(
    private val context: Context,
    onMemoryPressureCallback: ((MemoryPressureLevel) -> Unit)? = null
) : ComponentCallbacks2 {

    companion object {
        private const val TAG = "MemoryBudgetManager"
    }

    enum class MemoryResidencyMode {
        LOW_MEMORY,          // VAD + one active inference model (TTS/LLM unloaded dynamically)
        BALANCED,            // VAD + STT + LLM resident; TTS synthesized on-demand
        FAST_RESPONSE,       // VAD + STT + LLM + TTS all resident in RAM
        THERMAL_CONSTRAINED  // Minimal active set with truncated context window
    }

    enum class MemoryPressureLevel {
        NORMAL,
        MODERATE,
        CRITICAL
    }

    private val listeners = java.util.concurrent.CopyOnWriteArrayList<(MemoryPressureLevel) -> Unit>()

    init {
        if (onMemoryPressureCallback != null) {
            listeners.add(onMemoryPressureCallback)
        }
    }

    var onMemoryPressureCallback: ((MemoryPressureLevel) -> Unit)?
        get() = listeners.firstOrNull()
        set(value) {
            if (value != null && !listeners.contains(value)) {
                listeners.add(value)
            }
        }

    fun addListener(listener: (MemoryPressureLevel) -> Unit) {
        if (!listeners.contains(listener)) {
            listeners.add(listener)
        }
    }

    fun removeListener(listener: (MemoryPressureLevel) -> Unit) {
        listeners.remove(listener)
    }

    private val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
    private var registered = false

    fun register() {
        if (!registered) {
            context.registerComponentCallbacks(this)
            registered = true
        }
    }

    fun unregister() {
        if (registered) {
            context.unregisterComponentCallbacks(this)
            registered = false
        }
    }

    /**
     * Inspects current memory and determines appropriate residency mode.
     */
    fun recommendResidencyMode(isThermalThrottling: Boolean): MemoryResidencyMode {
        if (isThermalThrottling) {
            return MemoryResidencyMode.THERMAL_CONSTRAINED
        }

        val memInfo = ActivityManager.MemoryInfo()
        activityManager?.getMemoryInfo(memInfo)

        val totalMemMb = memInfo.totalMem / (1024 * 1024)
        val availMemMb = memInfo.availMem / (1024 * 1024)

        return when {
            totalMemMb < 4000 || memInfo.lowMemory || availMemMb < 800 -> MemoryResidencyMode.LOW_MEMORY
            totalMemMb < 8000 || availMemMb < 1800 -> MemoryResidencyMode.BALANCED
            else -> MemoryResidencyMode.FAST_RESPONSE
        }
    }

    fun getAvailableMemoryBytes(): Long {
        val memInfo = ActivityManager.MemoryInfo()
        activityManager?.getMemoryInfo(memInfo)
        return memInfo.availMem
    }

    // --- ComponentCallbacks2 Callbacks ---

    @Suppress("DEPRECATION")
    override fun onTrimMemory(level: Int) {
        val pressure = when (level) {
            ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL,
            ComponentCallbacks2.TRIM_MEMORY_COMPLETE -> {
                Log.w(TAG, "Critical memory trim requested (level=$level)")
                MemoryPressureLevel.CRITICAL
            }
            ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW,
            ComponentCallbacks2.TRIM_MEMORY_RUNNING_MODERATE,
            ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN -> {
                Log.i(TAG, "Moderate memory trim requested (level=$level)")
                MemoryPressureLevel.MODERATE
            }
            else -> MemoryPressureLevel.NORMAL
        }

        if (pressure != MemoryPressureLevel.NORMAL) {
            for (listener in listeners) {
                try {
                    listener.invoke(pressure)
                } catch (e: Exception) {
                    Log.e(TAG, "Error invoking memory pressure listener", e)
                }
            }
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {}

    @Deprecated("Deprecated in Android API 34")
    @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
    override fun onLowMemory() {
        Log.w(TAG, "System low memory callback triggered!")
        for (listener in listeners) {
            try {
                listener.invoke(MemoryPressureLevel.CRITICAL)
            } catch (e: Exception) {
                Log.e(TAG, "Error invoking memory pressure listener onLowMemory", e)
            }
        }
    }
}
