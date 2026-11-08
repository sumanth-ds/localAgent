package com.localagent.voice.runtime.models

import android.util.Log
import com.localagent.voice.runtime.capabilities.DeviceCapabilityProfile
import com.localagent.voice.runtime.capabilities.ExecutionBackend

/**
 * Intelligent model auto-selector implementing hard eligibility constraints and
 * multi-objective scoring for on-device AI tasks.
 */
class ModelSelector {
    companion object {
        private const val TAG = "ModelSelector"
    }

    data class SelectionContext(
        val language: String = "en-US",
        val availableMemoryBytes: Long,
        val isThermalThrottling: Boolean,
        val isBatterySaver: Boolean,
        val preferredBackend: ExecutionBackend = ExecutionBackend.CPU
    )

    data class ModelScore(
        val descriptor: ModelDescriptor,
        val score: Double,
        val eligible: Boolean,
        val disqualificationReason: String? = null
    )

    /**
     * Evaluates a candidate model against device constraints and selection context.
     */
    fun evaluateCandidate(
        model: ModelDescriptor,
        profile: DeviceCapabilityProfile,
        context: SelectionContext
    ): ModelScore {
        // 1. Minimum SDK constraint
        if (profile.sdkInt < model.minimumSdk) {
            return ModelScore(model, 0.0, false, "Device SDK ${profile.sdkInt} < model minimum ${model.minimumSdk}")
        }

        // 2. ABI Compatibility constraint
        val abiMatches = model.supportedAbis.isEmpty() || model.supportedAbis.any { abi ->
            profile.abiList.any { it.equals(abi, ignoreCase = true) }
        }
        if (!abiMatches) {
            return ModelScore(model, 0.0, false, "ABI incompatible with device ${profile.abiList}")
        }

        // 3. Language coverage constraint
        if (!model.supportedLanguages.contains(context.language) && !model.supportedLanguages.contains("*")) {
            return ModelScore(model, 0.0, false, "Language '${context.language}' not supported by model")
        }

        // 4. Memory budget constraint
        // If device has less memory than estimated runtime memory, reject
        val maxAllocatableMemory = (context.availableMemoryBytes * 0.70).toLong()
        if (model.estimatedRuntimeMemoryBytes > maxAllocatableMemory) {
            return ModelScore(
                model, 0.0, false,
                "Estimated memory (${model.estimatedMemoryMb}MB) exceeds safe memory budget (${maxAllocatableMemory / (1024 * 1024)}MB)"
            )
        }

        // 5. Thermal severe constraint: reject HIGH_QUALITY heavy models when device is throttling
        if (context.isThermalThrottling && model.qualityTier == ModelQualityTier.HIGH_QUALITY) {
            return ModelScore(model, 0.0, false, "High quality model rejected due to active thermal throttling")
        }

        // 6. Compute multi-objective score:
        // Score(m) = w_q * Quality - w_m * MemoryCost - w_t * ThermalCost
        val qualityScore = when (model.qualityTier) {
            ModelQualityTier.LIGHTWEIGHT -> 60.0
            ModelQualityTier.BALANCED -> 85.0
            ModelQualityTier.HIGH_QUALITY -> 100.0
        }

        // Memory penalty: 0 to 30 points based on proportion of memory used
        val memoryFraction = model.estimatedRuntimeMemoryBytes.toDouble() / context.availableMemoryBytes.toDouble()
        val memoryPenalty = (memoryFraction * 30.0).coerceIn(0.0, 30.0)

        // Battery saver penalty: prefer lightweight
        val batteryPenalty = if (context.isBatterySaver && model.qualityTier != ModelQualityTier.LIGHTWEIGHT) 20.0 else 0.0

        // Backend bonus: if preferred backend is supported
        val backendBonus = if (model.supportedBackends.contains(context.preferredBackend)) 10.0 else 0.0

        val finalScore = (qualityScore + backendBonus) - (memoryPenalty + batteryPenalty)

        return ModelScore(
            descriptor = model,
            score = finalScore,
            eligible = true
        )
    }

    /**
     * Selects the highest-scoring eligible model for a given task.
     */
    fun selectBestModel(
        candidates: List<ModelDescriptor>,
        task: ModelTask,
        profile: DeviceCapabilityProfile,
        context: SelectionContext
    ): ModelDescriptor? {
        val scored = candidates
            .filter { it.task == task }
            .map { evaluateCandidate(it, profile, context) }

        val eligible = scored.filter { it.eligible }.sortedByDescending { it.score }

        if (eligible.isEmpty()) {
            val reasons = scored.map { "${it.descriptor.modelId}: ${it.disqualificationReason}" }.joinToString("; ")
            Log.w(TAG, "No eligible models for task $task. Reasons: $reasons")
            return null
        }

        val chosen = eligible.first().descriptor
        Log.i(TAG, "Selected model for $task: ${chosen.modelId} (tier=${chosen.qualityTier}, score=${eligible.first().score})")
        return chosen
    }
}
