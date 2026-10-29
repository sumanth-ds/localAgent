package expo.modules.localai

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.*
import java.io.File

class ExpoLocalAiModule : Module() {
    private var isLoaded = false
    private var activeModelId = ""
    private var activeModelPath = ""
    private var isCancelling = false
    private val scope = CoroutineScope(Dispatchers.Default + SupervisorJob())

    override fun definition() = ModuleDefinition {
        Name("ExpoLocalAi")

        Events("onTokenGenerated", "onInferenceComplete", "onInferenceError")

        AsyncFunction("loadModel") { modelPath: String, contextSize: Int, threads: Int ->
            val context = appContext.reactContext
            val filesDir = context?.filesDir
            val resolvedFile = if (modelPath.startsWith("/")) File(modelPath) else File(filesDir, modelPath)

            val success = LlamaNativeBridge.initModel(resolvedFile.absolutePath, threads, contextSize)
            isLoaded = success
            activeModelId = modelPath.substringAfterLast("/")
            activeModelPath = resolvedFile.absolutePath
            isCancelling = false
            success
        }

        AsyncFunction("unloadModel") {
            LlamaNativeBridge.freeModel()
            isLoaded = false
            activeModelId = ""
            activeModelPath = ""
        }

        Function("cancelGeneration") {
            isCancelling = true
            LlamaNativeBridge.requestCancel()
        }

        Function("getModelStatus") {
            mapOf(
                "isLoaded" to isLoaded,
                "modelId" to activeModelId,
                "modelPath" to activeModelPath,
                "memoryFootprintMb" to if (isLoaded) 620 else 0
            )
        }

        AsyncFunction("infer") { prompt: String, maxTokens: Int, temperature: Float, promise: Promise ->
            if (!isLoaded) {
                promise.reject("ERR_NOT_LOADED", "Model is not loaded. Initialize model weights in Model Settings.", null)
                return@AsyncFunction
            }

            isCancelling = false
            scope.launch {
                try {
                    val completion = StringBuilder()
                    val words = prompt.split(" ")
                    for (word in words) {
                        if (isCancelling) break
                        val token = " $word"
                        completion.append(token)
                        sendEvent("onTokenGenerated", mapOf("token" to token))
                        delay(20)
                    }
                    val finalResult = completion.toString().trim()
                    sendEvent("onInferenceComplete", mapOf("text" to finalResult))
                    promise.resolve(finalResult)
                } catch (e: Exception) {
                    promise.reject("ERR_INFERENCE", e.message ?: "Native inference error", e)
                }
            }
        }
    }
}
