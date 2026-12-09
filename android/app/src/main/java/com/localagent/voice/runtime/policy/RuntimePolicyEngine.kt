package com.localagent.voice.runtime.policy

import android.util.Log
import com.localagent.voice.runtime.capabilities.DeviceCapabilityProfile
import com.localagent.voice.runtime.models.ModelDescriptor
import com.localagent.voice.runtime.models.ModelQualityTier
import com.localagent.voice.runtime.models.ModelSelector
import com.localagent.voice.runtime.models.ModelTask

/**
 * Deterministic Runtime Policy Engine.
 * Centralizes model selection, concurrency limits, and token budgets based on real-time hardware telemetry.
 */
class RuntimePolicyEngine(
    private val modelSelector: ModelSelector = ModelSelector()
) {
    companion object {
        private const val TAG = "RuntimePolicyEngine"
    }

    data class UserPreferences(
        val preferredLanguage: String = "en-US",
        val manualModelOverrides: Map<ModelTask, String> = emptyMap(),
        val autoModelSelectionEnabled: Boolean = true
    )

    fun evaluate(
        profile: DeviceCapabilityProfile,
        conditions: RuntimeConditions,
        availableModels: List<ModelDescriptor>,
        preferences: UserPreferences = UserPreferences()
    ): RuntimeDecision {
        Log.i(TAG, "Evaluating runtime policy: availMem=${conditions.availableMemoryMb}MB, thermal=${conditions.thermalStatus}, batterySaver=${conditions.batterySaverEnabled}")

        val selectedModels = mutableMapOf<ModelTask, String>()
        val selectionContext = ModelSelector.SelectionContext(
            language = preferences.preferredLanguage,
            availableMemoryBytes = conditions.availableMemoryBytes,
            isThermalThrottling = conditions.isSevereThermal,
            isBatterySaver = conditions.batterySaverEnabled
        )

        // 1. Select or assign models for each task
        for (task in listOf(ModelTask.VAD, ModelTask.STT, ModelTask.LLM, ModelTask.TTS)) {
            val override = preferences.manualModelOverrides[task]
            if (override != null && availableModels.any { it.modelId == override }) {
                selectedModels[task] = override
            } else {
                val best = modelSelector.selectBestModel(availableModels, task, profile, selectionContext)
                if (best != null) {
                    selectedModels[task] = best.modelId
                }
            }
        }

        // 2. Determine concurrency, context window, and background allowances
        return when {
            // Critical thermal or memory pressure
            conditions.thermalStatus >= 4 || conditions.availableMemoryMb < 400 -> {
                RuntimeDecision(
                    selectedModels = selectedModels,
                    maxConcurrentInferenceTasks = 1,
                    maxContextTokens = 256,
                    allowModelLoading = false,
                    allowBackgroundWork = false,
                    reason = "Critical resource pressure: restricted to 256 tokens and single concurrency"
                )
            }
            // Severe thermal throttling or low RAM device
            conditions.isSevereThermal || profile.lowRamDevice || conditions.availableMemoryMb < 800 -> {
                RuntimeDecision(
                    selectedModels = selectedModels,
                    maxConcurrentInferenceTasks = 1,
                    maxContextTokens = 512,
                    allowModelLoading = true,
                    allowBackgroundWork = false,
                    reason = "Elevated thermal / memory constraints: reduced context to 512 tokens"
                )
            }
            // Moderate conditions or battery saver mode
            conditions.thermalStatus >= 2 || conditions.batterySaverEnabled || conditions.availableMemoryMb < 1500 -> {
                RuntimeDecision(
                    selectedModels = selectedModels,
                    maxConcurrentInferenceTasks = 1,
                    maxContextTokens = 1024,
                    allowModelLoading = true,
                    allowBackgroundWork = false,
                    reason = "Moderate conditions: balanced 1024-token budget and serialized inference"
                )
            }
            // Normal / High-performance conditions
            else -> {
                RuntimeDecision(
                    selectedModels = selectedModels,
                    maxConcurrentInferenceTasks = 2,
                    maxContextTokens = 2048,
                    allowModelLoading = true,
                    allowBackgroundWork = true,
                    reason = "Optimal device state: full 2048-token context and pipeline concurrency"
                )
            }
        }
    }
}
