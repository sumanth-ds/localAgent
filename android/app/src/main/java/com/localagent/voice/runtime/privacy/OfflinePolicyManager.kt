package com.localagent.voice.runtime.privacy

import android.util.Log

/**
 * Enforces the offline boundary policy across all inference engines.
 *
 * Guarantees:
 * 1. Microphone audio, transcripts, context, and responses NEVER touch network sockets.
 * 2. Explicit model downloads are decoupled from inference and require user intent.
 * 3. Zero cloud LLM, STT, or TTS fallbacks.
 */
class OfflinePolicyManager(
    private var policy: RuntimePrivacyPolicy = RuntimePrivacyPolicy()
) {
    companion object {
        private const val TAG = "OfflinePolicyManager"
    }

    fun getPolicy(): RuntimePrivacyPolicy = policy

    fun updatePolicy(newPolicy: RuntimePrivacyPolicy) {
        policy = newPolicy
        Log.i(TAG, "Privacy policy updated: offlineRequired=${policy.offlineInferenceRequired}, allowScreenContext=${policy.allowScreenContext}")
    }

    /**
     * Validates that an inference request meets offline safety criteria.
     * Rejects any request containing remote endpoints or network URLs.
     */
    fun validateInferenceRequest(requestEndpoint: String?): Boolean {
        if (policy.offlineInferenceRequired && !requestEndpoint.isNullOrBlank()) {
            if (requestEndpoint.startsWith("http://", ignoreCase = true) ||
                requestEndpoint.startsWith("https://", ignoreCase = true) ||
                requestEndpoint.startsWith("ws://", ignoreCase = true) ||
                requestEndpoint.startsWith("wss://", ignoreCase = true)) {
                Log.e(TAG, "BLOCKED: Attempted network inference endpoint '$requestEndpoint' while offline inference is required!")
                return false
            }
        }
        return true
    }

    /**
     * Checks if model downloading is permitted under the current policy.
     */
    fun canDownloadModel(): Boolean = policy.allowModelDownloads

    /**
     * Checks if screen context is permitted for assist sessions.
     */
    fun canUseScreenContext(): Boolean = policy.allowScreenContext
}
