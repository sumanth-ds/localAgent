package expo.modules.agenttools.automation

import android.content.Context
import android.util.Log
import expo.modules.agenttools.accessibility.AccessibilityBridgeProvider
import expo.modules.agenttools.accessibility.ForegroundContext
import java.util.concurrent.ConcurrentHashMap

/**
 * Automation Session & Transaction Coordinator (Subsystem 5).
 *
 * Coordinates execution across app launches and window transitions, replacing
 * the fragile single-record pendingContext.
 */
object AutomationSessionCoordinator {
    private const val TAG = "AutomationCoordinator"

    private val activeTransactions = ConcurrentHashMap<String, AutomationTransaction>()
    private val navigationHistory = mutableListOf<String>()

    fun startTransaction(
        sessionId: String,
        action: String,
        target: String?,
        params: Map<String, Any?> = emptyMap(),
        expectedPackage: String? = null,
        timeoutMs: Long = 5000L
    ): AutomationTransaction {
        val tx = AutomationTransaction(
            sessionId = sessionId,
            action = action.uppercase(),
            target = target,
            parameters = params,
            expectedPackage = expectedPackage,
            timeoutMs = timeoutMs
        )
        activeTransactions[tx.transactionId] = tx
        Log.i(TAG, "Created transaction ${tx.transactionId} for action ${tx.action} (expectedPkg=$expectedPackage)")
        return tx
    }

    fun getTransaction(transactionId: String): AutomationTransaction? {
        return activeTransactions[transactionId]
    }

    fun updateStatus(transactionId: String, status: AutomationTransaction.TransactionStatus, error: String? = null) {
        val tx = activeTransactions[transactionId] ?: return
        tx.status = status
        tx.errorMessage = error
        Log.i(TAG, "Transaction $transactionId -> $status ${error?.let { "($it)" } ?: ""}")
        if (tx.isTerminal()) {
            activeTransactions.remove(transactionId)
        }
    }

    fun cancelTransaction(transactionId: String, reason: String = "User cancelled") {
        updateStatus(transactionId, AutomationTransaction.TransactionStatus.CANCELLED, reason)
    }

    fun recordForegroundPackage(pkg: String) {
        if (pkg.isNotBlank() && (navigationHistory.isEmpty() || navigationHistory.last() != pkg)) {
            navigationHistory.add(pkg)
            if (navigationHistory.size > 20) {
                navigationHistory.removeAt(0)
            }
        }
    }

    fun getCurrentForegroundPackage(): String {
        return when (val ctx = AccessibilityBridgeProvider.bridge.getForegroundContext()) {
            is ForegroundContext.Available -> ctx.packageName
            is ForegroundContext.Unavailable -> ""
        }
    }

    fun getNavigationHistory(): List<String> = navigationHistory.toList()

    fun clearAll() {
        activeTransactions.clear()
        navigationHistory.clear()
    }
}
