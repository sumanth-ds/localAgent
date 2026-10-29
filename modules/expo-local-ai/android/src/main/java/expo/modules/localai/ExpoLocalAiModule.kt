package expo.modules.localai

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.*

class ExpoLocalAiModule : Module() {
    private var isLoaded = false
    private var activeModelId = ""

    override fun definition() = ModuleDefinition {
        Name("ExpoLocalAi")

        Events("onTokenGenerated", "onInferenceComplete", "onInferenceError")

        AsyncFunction("loadModel") { modelPath: String, contextSize: Int, threads: Int ->
            val success = LlamaNativeBridge.initModel(modelPath, threads, contextSize)
            isLoaded = success
            activeModelId = modelPath.substringAfterLast("/")
            success
        }

        AsyncFunction("unloadModel") {
            LlamaNativeBridge.freeModel()
            isLoaded = false
            activeModelId = ""
        }

        Function("cancelGeneration") {
            LlamaNativeBridge.requestCancel()
        }

        Function("getModelStatus") {
            mapOf(
                "isLoaded" to isLoaded,
                "modelId" to activeModelId,
                "memoryFootprintMb" to if (isLoaded) 620 else 0
            )
        }
    }
}
