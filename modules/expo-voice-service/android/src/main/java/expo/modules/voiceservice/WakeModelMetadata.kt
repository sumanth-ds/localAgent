package expo.modules.voiceservice

/**
 * Model versioning and metadata specification for the wake-word engine.
 */
data class WakeModelMetadata(
    val modelName: String = "sherpa_zipformer2",
    val modelVersion: String = "1.x",
    val wakePhrase: String = "hey agent",
    val sampleRate: Int = 16_000,
    val modelType: String = "zipformer2",
    val inputFormat: String = "mono PCM 16-bit",
    val thresholdProfile: String = "adaptive_multi_tier",
    val trainingProfile: String = "sherpa-onnx-kws-zipformer-en-2023-06-26",
    val backend: String = "CPU"
) {
    companion object {
        val CURRENT = WakeModelMetadata(
            modelName = "sherpa_zipformer2",
            modelVersion = "1.12.20",
            wakePhrase = "hey agent",
            sampleRate = 16_000,
            modelType = "zipformer2",
            inputFormat = "mono PCM 16-bit",
            thresholdProfile = "adaptive_multi_tier",
            trainingProfile = "sherpa-kws-mobile-zipformer2",
            backend = "CPU"
        )
    }
}
