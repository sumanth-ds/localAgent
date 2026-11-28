package expo.modules.localai.runtime

enum class RuntimeBackend {
    CPU,
    GPU,
    NPU;

    companion object {
        fun fromString(value: String?): RuntimeBackend {
            return when (value?.uppercase()) {
                "GPU" -> GPU
                "NPU" -> NPU
                else -> CPU
            }
        }
    }
}

data class RuntimeConfig(
    val modelPath: String,
    val backend: RuntimeBackend = RuntimeBackend.CPU,
    val maxNumTokens: Int = 2048,
    val cacheDir: String? = null,
    val systemPrompt: String? = null
)
