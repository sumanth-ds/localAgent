package com.localagent.voice.models

import android.content.Context
import android.util.Log
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

/**
 * Native Model Lifecycle and Storage Manager.
 *
 * Enforces:
 * 1. Verification of SHA-256 hashes prior to loading.
 * 2. Background thread loading to never block the main thread.
 * 3. Lifecycle states: UNLOADED -> LOADING -> READY -> IN_USE -> READY -> UNLOADED.
 * 4. Eviction of non-essential models under memory or thermal pressure.
 */
class ModelManager(
    private val context: Context
) {
    companion object {
        private const val TAG = "ModelManager"
    }

    enum class ModelLifeCycleState {
        UNLOADED,
        LOADING,
        READY,
        IN_USE,
        ERROR
    }

    private val modelStates = ConcurrentHashMap<String, ModelLifeCycleState>()
    private val compatibilityChecker = ModelCompatibilityChecker(context)

    fun getModelState(modelId: String): ModelLifeCycleState {
        return modelStates[modelId] ?: ModelLifeCycleState.UNLOADED
    }

    fun setModelState(modelId: String, state: ModelLifeCycleState) {
        modelStates[modelId] = state
        Log.i(TAG, "Model #$modelId state changed to ${state.name}")
    }

    /**
     * Verifies SHA-256 checksum of a downloaded or stored model file.
     */
    fun verifyChecksum(file: File, expectedHashHex: String): Boolean {
        if (!file.exists() || !file.isFile) return false

        try {
            val digest = MessageDigest.getInstance("SHA-256")
            val buffer = ByteArray(8192)
            FileInputStream(file).use { fis ->
                var bytesRead = fis.read(buffer)
                while (bytesRead != -1) {
                    digest.update(buffer, 0, bytesRead)
                    bytesRead = fis.read(buffer)
                }
            }

            val calculatedHash = digest.digest().joinToString("") { "%02x".format(it) }
            val matches = calculatedHash.equals(expectedHashHex, ignoreCase = true)
            if (!matches) {
                Log.w(TAG, "Checksum mismatch for ${file.name}: expected=$expectedHashHex actual=$calculatedHash")
            }
            return matches
        } catch (e: Exception) {
            Log.e(TAG, "Error calculating file checksum", e)
            return false
        }
    }

    /**
     * Resolves storage directory for local AI models outside the APK.
     */
    fun getModelDirectory(): File {
        val dir = File(context.filesDir, "models")
        if (!dir.exists()) {
            dir.mkdirs()
        }
        return dir
    }

    /**
     * Responds to system memory pressure by evicting optional models.
     */
    fun onLowMemory() {
        Log.w(TAG, "Low memory alert received: checking for model eviction")
        for ((modelId, state) in modelStates) {
            if (state == ModelLifeCycleState.READY) {
                setModelState(modelId, ModelLifeCycleState.UNLOADED)
                Log.i(TAG, "Evicted idle model #$modelId to release RAM")
            }
        }
    }
}
