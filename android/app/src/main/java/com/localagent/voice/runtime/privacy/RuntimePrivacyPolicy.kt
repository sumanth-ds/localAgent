package com.localagent.voice.runtime.privacy

/**
 * Native privacy policy configuration with enforced safe defaults.
 */
data class RuntimePrivacyPolicy(
    val offlineInferenceRequired: Boolean = true,
    val persistConversationHistory: Boolean = true,
    val persistRawAudio: Boolean = false,
    val allowScreenContext: Boolean = false,
    val allowDiagnosticMetrics: Boolean = true,
    val allowModelDownloads: Boolean = true
) {
    init {
        // Enforce privacy invariant: raw audio must NEVER be persisted under standard policy
        require(!persistRawAudio) { "Raw audio persistence is strictly prohibited" }
    }
}
