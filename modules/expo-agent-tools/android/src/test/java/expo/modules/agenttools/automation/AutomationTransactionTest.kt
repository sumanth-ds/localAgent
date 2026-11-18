package expo.modules.agenttools.automation

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("AutomationTransaction lifecycle")
class AutomationTransactionTest {

    private fun transaction(timeoutMs: Long = 15_000L) = AutomationTransaction(
        sessionId = "session-1",
        action = "OPEN_APP",
        target = "com.example.app",
        timeoutMs = timeoutMs
    )

    @Test
    fun `new transactions start in created status`() {
        val tx = transaction()

        assertEquals(AutomationTransaction.TransactionStatus.CREATED, tx.status)
        assertTrue(tx.transactionId.isNotBlank())
        assertNull(tx.errorMessage)
        assertFalse(tx.isTerminal())
        assertFalse(tx.isExpired())
    }

    @Test
    fun `success failure and cancellation are terminal states`() {
        listOf(
            AutomationTransaction.TransactionStatus.SUCCEEDED,
            AutomationTransaction.TransactionStatus.FAILED,
            AutomationTransaction.TransactionStatus.CANCELLED
        ).forEach { status ->
            val tx = transaction().apply { this.status = status }
            assertTrue(tx.isTerminal(), status.name)
        }
    }

    @Test
    fun `in-flight states are not terminal`() {
        listOf(
            AutomationTransaction.TransactionStatus.CREATED,
            AutomationTransaction.TransactionStatus.WAITING_FOR_WINDOW,
            AutomationTransaction.TransactionStatus.RESOLVING_TARGET,
            AutomationTransaction.TransactionStatus.EXECUTING,
            AutomationTransaction.TransactionStatus.VERIFYING
        ).forEach { status ->
            val tx = transaction().apply { this.status = status }
            assertFalse(tx.isTerminal(), status.name)
        }
    }

    @Test
    fun `negative timeout marks the transaction expired`() {
        assertTrue(transaction(timeoutMs = -1L).isExpired())
    }

    @Test
    fun `long timeout leaves the transaction active`() {
        assertFalse(transaction(timeoutMs = 60_000L).isExpired())
    }

    @Test
    fun `session identifiers are preserved`() {
        val tx = transaction()

        assertEquals("session-1", tx.sessionId)
        assertEquals("OPEN_APP", tx.action)
        assertEquals("com.example.app", tx.target)
    }
}
