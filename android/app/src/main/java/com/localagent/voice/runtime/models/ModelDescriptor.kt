package com.localagent.voice.runtime.models

import com.localagent.voice.runtime.capabilities.ExecutionBackend

enum class ModelTask {
    STT,
    VAD,
    LLM,
    TTS
}

enum class ModelQualityTier {
    LIGHTWEIGHT,
    BALANCED,
    HIGH_QUALITY
}

/**
 * Metadata descriptor for an offline local AI model package.
 */
data class ModelDescriptor(
    val modelId: String,
    val task: ModelTask,
    val version: String,
    val artifactPath: String,
    val artifactSha256: String,
    val fileSizeBytes: Long,
    val estimatedRuntimeMemoryBytes: Long,
    val supportedAbis: Set<String>,
    val supportedBackends: Set<ExecutionBackend>,
    val supportedLanguages: Set<String>,
    val minimumSdk: Int,
    val contextLength: Int?,
    val licenseId: String,
    val qualityTier: ModelQualityTier
) {
    val estimatedMemoryMb: Long
        get() = estimatedRuntimeMemoryBytes / (1024 * 1024)

    val fileSizeMb: Long
        get() = fileSizeBytes / (1024 * 1024)
}
