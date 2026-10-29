package expo.modules.localai

object LlamaNativeBridge {
    init {
        try {
            System.loadLibrary("llama_engine")
        } catch (e: UnsatisfiedLinkError) {
            // Expected in mock or unit testing environments
        }
    }

    external fun nativeInitModel(modelPath: String, threads: Int, contextSize: Int): Boolean
    external fun nativeCancel()
    external fun nativeFree()

    fun initModel(modelPath: String, threads: Int, contextSize: Int): Boolean {
        return try {
            nativeInitModel(modelPath, threads, contextSize)
        } catch (e: Throwable) {
            false
        }
    }

    fun requestCancel() {
        try {
            nativeCancel()
        } catch (_: Throwable) {}
    }

    fun freeModel() {
        try {
            nativeFree()
        } catch (_: Throwable) {}
    }
}
