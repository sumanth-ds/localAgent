package expo.modules.voiceservice.speech

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.util.Log

/**
 * Speech Engine Registry & Capability Coordinator (Subsystem 3).
 *
 * Manages available speech engines and selects the optimal engine
 * based on device memory, offline constraints, and language support.
 */
class SpeechEngineRegistry(private val context: Context) {
    companion object {
        private const val TAG = "SpeechEngineRegistry"
    }

    private val registeredEngines = mutableMapOf<String, SpeechRecognitionEngine>()
    private var activeEngineId: String? = null

    init {
        // Register default platform engine
        val platformEngine = AndroidSpeechRecognizerEngine(context)
        registerEngine(platformEngine)
    }

    fun registerEngine(engine: SpeechRecognitionEngine) {
        registeredEngines[engine.engineId] = engine
        Log.i(TAG, "Registered speech engine: ${engine.engineId} (${engine.name})")
        if (activeEngineId == null) {
            activeEngineId = engine.engineId
        }
    }

    fun getEngine(engineId: String? = null): SpeechRecognitionEngine? {
        val targetId = engineId ?: activeEngineId ?: return null
        return registeredEngines[targetId]
    }

    fun getAvailableEngines(): List<Map<String, Any>> {
        return registeredEngines.values.map { engine ->
            mapOf(
                "engineId" to engine.engineId,
                "name" to engine.name,
                "supportsOffline" to engine.supportsOffline,
                "supportsStreaming" to engine.supportsStreaming,
                "isActive" to (engine.engineId == activeEngineId)
            )
        }
    }

    fun selectOptimalEngine(preferOffline: Boolean = true, language: String = "en-US"): SpeechRecognitionEngine? {
        val memInfo = ActivityManager.MemoryInfo()
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        am?.getMemoryInfo(memInfo)
        val totalRamGb = memInfo.totalMem / (1024.0 * 1024.0 * 1024.0)

        Log.i(TAG, "Device total RAM: ${"%.2f".format(totalRamGb)} GB")

        // If low RAM (< 3 GB), prefer platform Android SpeechRecognizer to avoid OOM
        if (totalRamGb < 3.0 && registeredEngines.containsKey(AndroidSpeechRecognizerEngine.ENGINE_ID)) {
            activeEngineId = AndroidSpeechRecognizerEngine.ENGINE_ID
            return registeredEngines[activeEngineId]
        }

        // Return user selected or first available
        return getEngine()
    }

    fun releaseAll() {
        for (engine in registeredEngines.values) {
            try {
                engine.release()
            } catch (e: Exception) {
                Log.w(TAG, "Error releasing engine ${engine.engineId}: ${e.message}")
            }
        }
        registeredEngines.clear()
        activeEngineId = null
    }
}
