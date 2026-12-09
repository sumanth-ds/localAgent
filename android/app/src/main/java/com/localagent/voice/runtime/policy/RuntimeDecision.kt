package com.localagent.voice.runtime.policy

import com.localagent.voice.runtime.models.ModelTask

/**
 * Deterministic policy decision returned by RuntimePolicyEngine.
 */
data class RuntimeDecision(
    val selectedModels: Map<ModelTask, String>,
    val maxConcurrentInferenceTasks: Int,
    val maxContextTokens: Int,
    val allowModelLoading: Boolean,
    val allowBackgroundWork: Boolean,
    val reason: String
)
