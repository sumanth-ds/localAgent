package expo.modules.agenttools.automation

import expo.modules.agenttools.testing.AccessibilityStateTestHook
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("AutomationSessionCoordinator transactions and navigation history")
class AutomationSessionCoordinatorTest {

    @BeforeEach
    fun setUp() {
        AutomationSessionCoordinator.clearAll()
        AccessibilityStateTestHook.reset()
    }

    @AfterEach
    fun tearDown() {
        AutomationSessionCoordinator.clearAll()
        AccessibilityStateTestHook.reset()
    }

    @Test
    fun `startTransaction stores an uppercase action with its session metadata`() {
        val tx = AutomationSessionCoordinator.startTransaction(
            sessionId = "session-9",
            action = "open_app",
            target = "com.example.app",
            params = mapOf("package" to "com.example.app"),
            expectedPackage = "com.example.app",
            timeoutMs = 2_000L
        )

        val stored = AutomationSessionCoordinator.getTransaction(tx.transactionId)
        assertNotNull(stored)
        assertEquals("OPEN_APP", stored!!.action)
        assertEquals("session-9", stored.sessionId)
        assertEquals("com.example.app", stored.expectedPackage)
        assertEquals(2_000L, stored.timeoutMs)
    }

    @Test
    fun `terminal status removes the transaction from the registry`() {
        val tx = AutomationSessionCoordinator.startTransaction("session-1", "OPEN_APP", null)

        AutomationSessionCoordinator.updateStatus(
            tx.transactionId,
            AutomationTransaction.TransactionStatus.SUCCEEDED
        )

        assertNull(AutomationSessionCoordinator.getTransaction(tx.transactionId))
    }

    @Test
    fun `non-terminal status keeps the transaction addressable`() {
        val tx = AutomationSessionCoordinator.startTransaction("session-1", "OPEN_APP", null)

        AutomationSessionCoordinator.updateStatus(
            tx.transactionId,
            AutomationTransaction.TransactionStatus.EXECUTING
        )

        assertNotNull(AutomationSessionCoordinator.getTransaction(tx.transactionId))
    }

    @Test
    fun `failure status records the error message`() {
        val tx = AutomationSessionCoordinator.startTransaction("session-1", "OPEN_APP", null)

        AutomationSessionCoordinator.updateStatus(
            tx.transactionId,
            AutomationTransaction.TransactionStatus.FAILED,
            error = "target not found"
        )

        assertNull(AutomationSessionCoordinator.getTransaction(tx.transactionId))
    }

    @Test
    fun `cancelTransaction withdraws a pending transaction`() {
        val tx = AutomationSessionCoordinator.startTransaction("session-1", "SEND_SMS", null)

        AutomationSessionCoordinator.cancelTransaction(tx.transactionId, "user denied")

        assertNull(AutomationSessionCoordinator.getTransaction(tx.transactionId))
    }

    @Test
    fun `updating an unknown transaction is a no-op`() {
        AutomationSessionCoordinator.updateStatus(
            "missing",
            AutomationTransaction.TransactionStatus.SUCCEEDED
        )

        assertNull(AutomationSessionCoordinator.getTransaction("missing"))
    }

    @Test
    fun `navigation history ignores blanks and consecutive duplicates`() {
        AutomationSessionCoordinator.recordForegroundPackage("com.a")
        AutomationSessionCoordinator.recordForegroundPackage("com.a")
        AutomationSessionCoordinator.recordForegroundPackage("")
        AutomationSessionCoordinator.recordForegroundPackage("com.b")

        assertEquals(listOf("com.a", "com.b"), AutomationSessionCoordinator.getNavigationHistory())
    }

    @Test
    fun `navigation history is capped at twenty entries`() {
        repeat(25) { index -> AutomationSessionCoordinator.recordForegroundPackage("com.app$index") }

        val history = AutomationSessionCoordinator.getNavigationHistory()
        assertEquals(20, history.size)
        assertEquals("com.app5", history.first())
        assertEquals("com.app24", history.last())
    }

    @Test
    fun `current foreground package mirrors the accessibility service`() {
        AccessibilityStateTestHook.setForeground("com.example.foreground")

        assertEquals("com.example.foreground", AutomationSessionCoordinator.getCurrentForegroundPackage())
    }

    @Test
    fun `clearAll resets transactions and navigation history`() {
        AutomationSessionCoordinator.startTransaction("session-1", "OPEN_APP", null)
        AutomationSessionCoordinator.recordForegroundPackage("com.a")

        AutomationSessionCoordinator.clearAll()

        assertTrue(AutomationSessionCoordinator.getNavigationHistory().isEmpty())
    }
}
