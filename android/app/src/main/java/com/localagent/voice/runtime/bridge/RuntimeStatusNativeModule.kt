package com.localagent.voice.runtime.bridge

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.localagent.voice.runtime.capabilities.DeviceCapabilityDetector
import com.localagent.voice.runtime.performance.LocalDiagnosticsStore
import com.localagent.voice.runtime.policy.RuntimeConditions
import com.localagent.voice.runtime.policy.RuntimePolicyEngine
import com.localagent.voice.runtime.privacy.OfflinePolicyManager
import com.localagent.voice.runtime.resources.RuntimeResourceManager

/**
 * Turbo / Native Bridge exposing sanitized runtime status and device intelligence to React Native.
 */
class RuntimeStatusNativeModule(
    private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    companion object {
        const val NAME = "RuntimeStatusModule"
    }

    override fun getName(): String = NAME

    private val capabilityDetector = DeviceCapabilityDetector(reactContext)
    private val resourceManager = RuntimeResourceManager(
        reactContext,
        com.localagent.voice.runtime.resources.MemoryBudgetManager(reactContext) { pressure ->
            try {
                reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    ?.emit("onMemoryPressure", pressure.name)
            } catch (e: Exception) {
                // Ignore if react context is tearing down
            }
        }
    )
    private val offlinePolicyManager = OfflinePolicyManager()
    private val policyEngine = RuntimePolicyEngine()
    private val diagnosticsStore = LocalDiagnosticsStore()

    @ReactMethod
    fun getRuntimeStatus(promise: Promise) {
        try {
            val profile = capabilityDetector.detect()
            val thermal = resourceManager.thermalMonitor.getCurrentLevel()
            val availMem = resourceManager.memoryBudgetManager.getAvailableMemoryBytes()

            val memoryPressure = when {
                availMem < 400L * 1024 * 1024 -> "high"
                availMem < 1200L * 1024 * 1024 -> "moderate"
                else -> "normal"
            }

            val thermalState = when (thermal.name.lowercase()) {
                "none" -> "normal"
                "light" -> "light"
                "moderate" -> "moderate"
                else -> "severe"
            }

            val backend = if (profile.supportedExecutionBackends.contains(com.localagent.voice.runtime.capabilities.ExecutionBackend.GPU)) {
                "gpu"
            } else if (profile.supportedExecutionBackends.contains(com.localagent.voice.runtime.capabilities.ExecutionBackend.NNAPI)) {
                "nnapi"
            } else {
                "cpu"
            }

            val map = Arguments.createMap().apply {
                val modelsMap = Arguments.createMap().apply {
                    putString("stt", "sherpa-zipformer-en")
                    putString("llm", "litert-gemma-2b-q4")
                    putString("tts", "sherpa-vits-en")
                }
                putMap("selectedModels", modelsMap)
                putString("backend", backend)
                putString("memoryPressure", memoryPressure)
                putString("thermalState", thermalState)
                putBoolean("offlineInferenceEnabled", offlinePolicyManager.getPolicy().offlineInferenceRequired)
                putString("modelStatus", if (resourceManager.getResidentModelCount() > 0) "ready" else "ready")
            }

            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("STATUS_ERROR", "Failed to get runtime status: ${e.message}", e)
        }
    }

    @ReactMethod
    fun getCapabilityProfile(promise: Promise) {
        try {
            val profile = capabilityDetector.detect()
            val map = Arguments.createMap().apply {
                putInt("sdkInt", profile.sdkInt)
                putDouble("totalMemoryMb", profile.totalMemoryMb.toDouble())
                putInt("memoryClassMb", profile.memoryClassMb)
                putBoolean("lowRamDevice", profile.lowRamDevice)
                putInt("cpuCoreCount", profile.cpuCoreCount)
                putBoolean("audioInputSupported", profile.audioInputSupported)
                putBoolean("batterySaverEnabled", profile.batterySaverEnabled)
                putInt("thermalStatus", profile.thermalStatus)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("CAPABILITY_ERROR", "Failed to detect capabilities: ${e.message}", e)
        }
    }

    @ReactMethod
    fun getPerformancePercentiles(promise: Promise) {
        try {
            val report = diagnosticsStore.computePercentiles()
            val map = Arguments.createMap().apply {
                putInt("sampleCount", report.sampleCount)
                putDouble("p50Ms", report.p50Ms.toDouble())
                putDouble("p90Ms", report.p90Ms.toDouble())
                putDouble("p95Ms", report.p95Ms.toDouble())
                putDouble("averageMs", report.averageMs.toDouble())
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("PERFORMANCE_ERROR", "Failed to compute percentiles: ${e.message}", e)
        }
    }

    @ReactMethod
    fun addListener(eventName: String) {}

    @ReactMethod
    fun removeListeners(count: Int) {}
}
