package com.localagent.voice.runtime.resources

import android.content.Context
import android.util.Log
import java.util.concurrent.ConcurrentHashMap

/**
 * Coordinates memory budgets and thermal adaptations.
 * Executes the structured resource release hierarchy during memory or thermal pressure.
 */
class RuntimeResourceManager(
    private val context: Context,
    val memoryBudgetManager: MemoryBudgetManager = MemoryBudgetManager(context),
    val thermalMonitor: ThermalMonitor = ThermalMonitor(context, {})
) {
    companion object {
        private const val TAG = "RuntimeResourceManager"
    }

    private val residentModels = ConcurrentHashMap<String, Boolean>()
    private var activeThermalLevel: ThermalMonitor.ThermalLevel = ThermalMonitor.ThermalLevel.NONE
    private val releaseListeners = java.util.concurrent.CopyOnWriteArrayList<(MemoryBudgetManager.MemoryPressureLevel) -> Unit>()

    init {
        memoryBudgetManager.addListener { pressure ->
            handlePressure(pressure)
        }
        memoryBudgetManager.register()
    }

    fun addReleaseListener(listener: (MemoryBudgetManager.MemoryPressureLevel) -> Unit) {
        if (!releaseListeners.contains(listener)) {
            releaseListeners.add(listener)
        }
    }

    fun removeReleaseListener(listener: (MemoryBudgetManager.MemoryPressureLevel) -> Unit) {
        releaseListeners.remove(listener)
    }

    fun start() {
        thermalMonitor.start()
    }

    fun stop() {
        thermalMonitor.stop()
        memoryBudgetManager.unregister()
    }

    fun registerLoadedModel(modelId: String) {
        residentModels[modelId] = true
        Log.i(TAG, "Model #$modelId marked resident in memory (total resident: ${residentModels.size})")
    }

    fun unregisterModel(modelId: String) {
        residentModels.remove(modelId)
        Log.i(TAG, "Model #$modelId unloaded (total resident: ${residentModels.size})")
    }

    fun getResidentModelCount(): Int = residentModels.size

    /**
     * Executes the graceful eviction hierarchy:
     * 1. Drop unused audio buffers
     * 2. Clear disposable inference caches
     * 3. Unload inactive TTS model
     * 4. Request context length reduction
     * 5. Unload idle models
     */
    fun handlePressure(pressure: MemoryBudgetManager.MemoryPressureLevel) {
        Log.w(TAG, "Executing memory pressure release: level=${pressure.name}")
        when (pressure) {
            MemoryBudgetManager.MemoryPressureLevel.MODERATE -> {
                // Evict non-essential models (e.g. TTS if not speaking)
                residentModels.keys.filter { it.contains("tts", ignoreCase = true) }.forEach {
                    unregisterModel(it)
                }
            }
            MemoryBudgetManager.MemoryPressureLevel.CRITICAL -> {
                // Evict all non-critical models
                residentModels.keys.filter { !it.contains("vad", ignoreCase = true) }.forEach {
                    unregisterModel(it)
                }
            }
            MemoryBudgetManager.MemoryPressureLevel.NORMAL -> {}
        }
        for (listener in releaseListeners) {
            try {
                listener(pressure)
            } catch (e: Exception) {
                Log.e(TAG, "Error invoking resource release listener", e)
            }
        }
    }
}
