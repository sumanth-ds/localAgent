package com.localagent.voice.runtime.performance

import com.localagent.voice.runtime.capabilities.ExecutionBackend

enum class InferenceOutcome {
    SUCCESS,
    CANCELLED,
    OUT_OF_MEMORY,
    MODEL_LOAD_FAILURE,
    RUNTIME_FAILURE
}

/**
 * Structured local inference telemetry record with strictly ZERO PII.
 */
data class InferenceMetrics(
    val modelId: String,
    val modelVersion: String,
    val backend: ExecutionBackend,
    val modelLoadMs: Long,
    val timeToFirstTokenMs: Long?,
    val totalInferenceMs: Long,
    val inputTokenCount: Int,
    val outputTokenCount: Int,
    val peakMemoryBytes: Long?,
    val thermalStatusAtStart: Int,
    val thermalStatusAtEnd: Int,
    val outcome: InferenceOutcome
) {
    val tokensPerSecond: Double
        get() = if (totalInferenceMs > 0 && outputTokenCount > 0) {
            (outputTokenCount.toDouble() / totalInferenceMs.toDouble()) * 1000.0
        } else {
            0.0
        }
}
