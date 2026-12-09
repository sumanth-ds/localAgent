package expo.modules.localai

import android.content.ComponentCallbacks2
import android.content.Context
import android.content.res.Configuration
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.localai.profiler.DeviceProfiler
import expo.modules.localai.profiler.MemoryDetector
import expo.modules.localai.profiler.ThermalDetector
import expo.modules.localai.runtime.LiteRtLmBridge
import expo.modules.localai.runtime.RuntimeBackend
import expo.modules.localai.runtime.RuntimeConfig
import expo.modules.localai.storage.DeviceProfileStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class ExpoLocalAiModule : Module() {
    private val context: Context
        get() = appContext.reactContext
            ?: throw IllegalStateException("React context is not available")

    private val profileStore: DeviceProfileStore by lazy {
        DeviceProfileStore(context.applicationContext)
    }

    private val bridge: LiteRtLmBridge by lazy {
        LiteRtLmBridge()
    }

    private val trimCallbacks = object : ComponentCallbacks2 {
        override fun onTrimMemory(level: Int) {
            bridge.onTrimMemory(level)
        }

        override fun onConfigurationChanged(newConfig: Configuration) {}

        @Deprecated("Deprecated in Java")
        override fun onLowMemory() {
            bridge.onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL)
        }
    }

    override fun definition() = ModuleDefinition {
        Name("ExpoLocalAi")

        Events("onRuntimeEvent")

        OnCreate {
            try {
                context.applicationContext.registerComponentCallbacks(trimCallbacks)
            } catch (_: Throwable) {
            }
        }

        OnDestroy {
            try {
                context.applicationContext.unregisterComponentCallbacks(trimCallbacks)
            } catch (_: Throwable) {
            }
            bridge.shutdown()
        }

        AsyncFunction("getDeviceProfileAsync") Coroutine { forceRefresh: Boolean? ->
            withContext(Dispatchers.Default) {
                val refresh = forceRefresh == true
                if (!refresh) {
                    val cached = profileStore.loadCachedProfile()
                    if (cached != null) {
                        return@withContext cached.toMap()
                    }
                }
                val fresh = DeviceProfiler.profile(context.applicationContext)
                profileStore.saveStaticProfile(fresh)
                fresh.toMap()
            }
        }

        AsyncFunction("getRuntimeConditionsAsync") Coroutine { ->
            withContext(Dispatchers.Default) {
                val appCtx = context.applicationContext
                mapOf(
                    "thermal" to ThermalDetector.detectThermal(appCtx).toMap(),
                    "battery" to ThermalDetector.detectBattery(appCtx).toMap(),
                    "memory" to MemoryDetector.detect(appCtx).toMap(),
                    "sampledAtMs" to System.currentTimeMillis()
                )
            }
        }

        AsyncFunction("clearProfileCacheAsync") Coroutine { ->
            profileStore.clear()
        }

        AsyncFunction("initializeRuntimeAsync") Coroutine { params: Map<String, Any?> ->
            withContext(Dispatchers.IO) {
                val startMs = System.currentTimeMillis()
                val modelPath = params["modelPath"] as? String ?: ""
                val backend = RuntimeBackend.fromString(params["backend"] as? String)
                val maxNumTokens = (params["maxNumTokens"] as? Number)?.toInt() ?: 2048
                val cacheDir = params["cacheDir"] as? String
                val systemPrompt = params["systemPrompt"] as? String

                val (ok, err) = bridge.initialize(
                    RuntimeConfig(
                        modelPath = modelPath,
                        backend = backend,
                        maxNumTokens = maxNumTokens,
                        cacheDir = cacheDir,
                        systemPrompt = systemPrompt
                    )
                )

                mapOf(
                    "success" to ok,
                    "loadTimeMs" to (System.currentTimeMillis() - startMs),
                    "error" to err
                )
            }
        }

        AsyncFunction("startGenerationAsync") Coroutine { params: Map<String, Any?> ->
            val requestId = params["requestId"] as? String
                ?: throw IllegalArgumentException("requestId is required")
            val prompt = params["prompt"] as? String ?: ""
            val systemPrompt = params["systemPrompt"] as? String

            bridge.generateAsync(requestId, prompt, systemPrompt) { event ->
                sendEvent("onRuntimeEvent", event.toMap())
            }
        }

        AsyncFunction("cancelGenerationAsync") Coroutine { requestId: String? ->
            bridge.cancel(requestId)
        }

        AsyncFunction("unloadRuntimeAsync") Coroutine { ->
            withContext(Dispatchers.IO) {
                bridge.unload()
            }
        }
    }
}
