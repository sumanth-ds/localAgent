package com.localagent.voice.models

/**
 * Model catalog metadata and registry for on-device AI packages.
 */
object ModelRegistry {

    enum class ModelType {
        STT,
        LLM,
        TTS,
        VAD
    }

    data class ModelMetadata(
        val modelId: String,
        val type: ModelType,
        val name: String,
        val version: String,
        val language: String,
        val sizeMb: Long,
        val expectedSha256: String,
        val recommendedTier: ModelCompatibilityChecker.DeviceTier,
        var installedPath: String? = null
    )

    val DEFAULT_MODELS = listOf(
        ModelMetadata(
            modelId = "sherpa-onnx-zipformer-en",
            type = ModelType.STT,
            name = "Sherpa-ONNX Streaming Zipformer (English)",
            version = "1.0.0",
            language = "en-US",
            sizeMb = 48,
            expectedSha256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            recommendedTier = ModelCompatibilityChecker.DeviceTier.LOW_MEMORY
        ),
        ModelMetadata(
            modelId = "litert-gemma-2b-q4",
            type = ModelType.LLM,
            name = "LiteRT Gemma 2B 4-bit Quantized",
            version = "2.0.0",
            language = "en-US",
            sizeMb = 1450,
            expectedSha256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            recommendedTier = ModelCompatibilityChecker.DeviceTier.MID_RANGE
        ),
        ModelMetadata(
            modelId = "sherpa-onnx-vits-en",
            type = ModelType.TTS,
            name = "Sherpa-ONNX VITS Speech Synthesizer",
            version = "1.0.0",
            language = "en-US",
            sizeMb = 35,
            expectedSha256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            recommendedTier = ModelCompatibilityChecker.DeviceTier.LOW_MEMORY
        )
    )
}
