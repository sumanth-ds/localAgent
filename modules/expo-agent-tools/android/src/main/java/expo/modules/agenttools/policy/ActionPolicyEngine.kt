package expo.modules.agenttools.policy

import android.content.Context
import android.util.Log
import expo.modules.agenttools.automation.AutomationSessionCoordinator

/**
 * Deterministic Security Policy Engine (Subsystem 4/5).
 *
 * The LLM is an untrusted proposer, never the authority.
 * Every proposed action is classified by risk tier and gated according to deterministic security rules.
 */
object ActionPolicyEngine {
    private const val TAG = "ActionPolicyEngine"

    enum class RiskTier {
        LOW,
        MEDIUM,
        HIGH,
        DESTRUCTIVE
    }

    enum class Decision {
        ALLOW,
        REQUIRE_PHYSICAL_CONFIRMATION,
        REQUIRE_BIOMETRIC_AUTH,
        DENY
    }

    data class PolicyEvaluation(
        val action: String,
        val riskTier: RiskTier,
        val decision: Decision,
        val reason: String,
        val requiredPermission: String? = null
    )

    private val LOW_RISK_ACTIONS = setOf(
        "OPEN_APP", "LAUNCH_APP", "SWITCH_APP",
        "BACK", "HOME", "RECENTS",
        "INSPECT_SCREEN", "READ_SCREEN",
        "UI_SCROLL", "SWIPE", "SEARCH_APP"
    )

    private val MEDIUM_RISK_ACTIONS = setOf(
        "OPEN_SETTINGS", "UI_CLICK", "UI_TYPE",
        "PLAY_MEDIA", "SEARCH_YOUTUBE", "SEARCH_WEB"
    )

    private val HIGH_RISK_ACTIONS = setOf(
        "SEND_SMS", "CALL_PHONE", "MAKE_CALL",
        "SET_ALARM", "SCHEDULE_ALARM",
        "MODIFY_SETTINGS", "CHANGE_WIFI", "TOGGLE_BLUETOOTH"
    )

    private val DESTRUCTIVE_ACTIONS = setOf(
        "DELETE_FILE", "CLEAR_DATA", "UNINSTALL_APP",
        "FORCE_STOP_APP", "FACTORY_RESET", "PURCHASE"
    )

    fun evaluate(action: String, target: String?, params: Map<String, Any?> = emptyMap()): PolicyEvaluation {
        val upper = action.trim().uppercase()

        // 1. Destructive actions
        if (DESTRUCTIVE_ACTIONS.contains(upper)) {
            return PolicyEvaluation(
                action = upper,
                riskTier = RiskTier.DESTRUCTIVE,
                decision = Decision.REQUIRE_BIOMETRIC_AUTH,
                reason = "Action '$upper' is destructive and requires biometric authorization."
            )
        }

        // 2. High risk actions
        if (HIGH_RISK_ACTIONS.contains(upper)) {
            return PolicyEvaluation(
                action = upper,
                riskTier = RiskTier.HIGH,
                decision = Decision.REQUIRE_PHYSICAL_CONFIRMATION,
                reason = "Action '$upper' modifies external state or incurs communication costs."
            )
        }

        // 3. Medium risk actions
        if (MEDIUM_RISK_ACTIONS.contains(upper)) {
            // Typing text or clicking buttons in sensitive apps could be high risk
            val isSensitiveTarget = target?.contains("bank", ignoreCase = true) == true ||
                                   target?.contains("wallet", ignoreCase = true) == true ||
                                   target?.contains("auth", ignoreCase = true) == true

            if (isSensitiveTarget) {
                return PolicyEvaluation(
                    action = upper,
                    riskTier = RiskTier.HIGH,
                    decision = Decision.REQUIRE_PHYSICAL_CONFIRMATION,
                    reason = "Target '$target' is classified as sensitive financial/auth context."
                )
            }

            return PolicyEvaluation(
                action = upper,
                riskTier = RiskTier.MEDIUM,
                decision = Decision.ALLOW,
                reason = "Action '$upper' is standard user navigation."
            )
        }

        // 4. Low risk actions
        if (LOW_RISK_ACTIONS.contains(upper)) {
            return PolicyEvaluation(
                action = upper,
                riskTier = RiskTier.LOW,
                decision = Decision.ALLOW,
                reason = "Action '$upper' is safe read-only or foreground navigation."
            )
        }

        // Unknown actions default to rejection
        Log.w(TAG, "Unrecognized action '$upper', rejecting by default.")
        return PolicyEvaluation(
            action = upper,
            riskTier = RiskTier.HIGH,
            decision = Decision.DENY,
            reason = "Action '$upper' is not in the recognized action allowlist."
        )
    }

    /**
     * Validates confirmation for a pending transaction.
     * Voice-only confirmation is prohibited for Tier 3/4 operations;
     * physical touch confirmation (via ConfirmationAuthority) or biometric verification is required.
     */
    fun validateConfirmation(
        utterance: String,
        pendingTransactionId: String?,
        isBiometricVerified: Boolean = false,
        isPhysicalConfirmation: Boolean = false
    ): Boolean {
        if (pendingTransactionId.isNullOrBlank()) {
            Log.w(TAG, "Confirmation rejected: No active transaction pending confirmation.")
            return false
        }

        val tx = AutomationSessionCoordinator.getTransaction(pendingTransactionId)
        if (tx == null) {
            Log.w(TAG, "Confirmation rejected: Transaction $pendingTransactionId not found.")
            return false
        }
        if (tx.isExpired()) {
            Log.w(TAG, "Confirmation rejected: Transaction $pendingTransactionId has expired.")
            AutomationSessionCoordinator.cancelTransaction(pendingTransactionId, "Confirmation expired")
            return false
        }
        if (tx.isTerminal()) {
            Log.w(TAG, "Confirmation rejected: Transaction $pendingTransactionId is already in terminal state ${tx.status}.")
            return false
        }

        if (!isBiometricVerified && !isPhysicalConfirmation) {
            Log.i(TAG, "Voice-only confirmation rejected for transaction $pendingTransactionId")
            return false
        }

        Log.i(TAG, "Confirmation accepted for transaction $pendingTransactionId")
        return true
    }
}
