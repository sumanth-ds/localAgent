package expo.modules.agenttools.automation

import java.util.UUID

/**
 * Atomic Automation Transaction (Subsystem 5).
 *
 * Replaces fragile pendingContext by maintaining an explicit, session-bound lifecycle
 * for cross-app automation steps.
 */
data class AutomationTransaction(
    val transactionId: String = UUID.randomUUID().toString(),
    val sessionId: String,
    val action: String,
    val target: String? = null,
    val parameters: Map<String, Any?> = emptyMap(),
    val expectedPackage: String? = null,
    var status: TransactionStatus = TransactionStatus.CREATED,
    val timeoutMs: Long = 15000L,
    val createdAt: Long = System.currentTimeMillis(),
    var errorMessage: String? = null
) {
    enum class TransactionStatus {
        CREATED,
        WAITING_FOR_WINDOW,
        RESOLVING_TARGET,
        EXECUTING,
        VERIFYING,
        SUCCEEDED,
        FAILED,
        CANCELLED
    }

    fun isTerminal(): Boolean {
        return status == TransactionStatus.SUCCEEDED ||
               status == TransactionStatus.FAILED ||
               status == TransactionStatus.CANCELLED
    }

    fun isExpired(): Boolean {
        return (System.currentTimeMillis() - createdAt) > timeoutMs
    }
}
