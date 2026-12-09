package expo.modules.agenttools.policy

import expo.modules.agenttools.automation.AutomationSessionCoordinator
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("ActionPolicyEngine deterministic risk gating")
class ActionPolicyEngineTest {

    @AfterEach
    fun tearDown() {
        AutomationSessionCoordinator.clearAll()
    }

    @Test
    fun `low risk navigation is allowed`() {
        val evaluation = ActionPolicyEngine.evaluate("open_app", "com.example.app")

        assertEquals(ActionPolicyEngine.RiskTier.LOW, evaluation.riskTier)
        assertEquals(ActionPolicyEngine.Decision.ALLOW, evaluation.decision)
        assertEquals("OPEN_APP", evaluation.action)
    }

    @Test
    fun `medium risk screen interaction is allowed`() {
        val evaluation = ActionPolicyEngine.evaluate("UI_CLICK", "com.example.app")

        assertEquals(ActionPolicyEngine.RiskTier.MEDIUM, evaluation.riskTier)
        assertEquals(ActionPolicyEngine.Decision.ALLOW, evaluation.decision)
    }

    @Test
    fun `high risk communication actions require physical confirmation`() {
        listOf("SEND_SMS", "CALL_PHONE", "SET_ALARM", "MODIFY_SETTINGS").forEach { action ->
            val evaluation = ActionPolicyEngine.evaluate(action, null)

            assertEquals(ActionPolicyEngine.RiskTier.HIGH, evaluation.riskTier, action)
            assertEquals(ActionPolicyEngine.Decision.REQUIRE_PHYSICAL_CONFIRMATION, evaluation.decision, action)
        }
    }

    @Test
    fun `destructive actions require biometric authorization`() {
        listOf("DELETE_FILE", "UNINSTALL_APP", "FACTORY_RESET", "PURCHASE").forEach { action ->
            val evaluation = ActionPolicyEngine.evaluate(action, "/sdcard/file.txt")

            assertEquals(ActionPolicyEngine.RiskTier.DESTRUCTIVE, evaluation.riskTier, action)
            assertEquals(ActionPolicyEngine.Decision.REQUIRE_BIOMETRIC_AUTH, evaluation.decision, action)
        }
    }

    @Test
    fun `medium risk action against a banking target is escalated`() {
        val evaluation = ActionPolicyEngine.evaluate("UI_TYPE", "com.example.bank.wallet")

        assertEquals(ActionPolicyEngine.RiskTier.HIGH, evaluation.riskTier)
        assertEquals(ActionPolicyEngine.Decision.REQUIRE_PHYSICAL_CONFIRMATION, evaluation.decision)
        assertTrue(evaluation.reason.contains("sensitive"))
    }

    @Test
    fun `unknown actions are denied by default`() {
        val evaluation = ActionPolicyEngine.evaluate("SOMETHING_UNSAFE", null)

        assertEquals(ActionPolicyEngine.RiskTier.HIGH, evaluation.riskTier)
        assertEquals(ActionPolicyEngine.Decision.DENY, evaluation.decision)
    }

    @Test
    fun `action names are normalised before classification`() {
        val evaluation = ActionPolicyEngine.evaluate("   send_sms   ", null)

        assertEquals("SEND_SMS", evaluation.action)
        assertEquals(ActionPolicyEngine.Decision.REQUIRE_PHYSICAL_CONFIRMATION, evaluation.decision)
    }

    @Test
    fun `voice-only confirmation is rejected for high risk transactions`() {
        val transaction = AutomationSessionCoordinator.startTransaction("session-1", "SEND_SMS", null)

        val accepted = ActionPolicyEngine.validateConfirmation("yes", transaction.transactionId)

        assertFalse(accepted)
    }

    @Test
    fun `physical confirmation is accepted for a live transaction`() {
        val transaction = AutomationSessionCoordinator.startTransaction("session-1", "SEND_SMS", null)

        val accepted = ActionPolicyEngine.validateConfirmation(
            utterance = "",
            pendingTransactionId = transaction.transactionId,
            isPhysicalConfirmation = true
        )

        assertTrue(accepted)
    }

    @Test
    fun `confirmation rejects missing transaction ids`() {
        assertFalse(ActionPolicyEngine.validateConfirmation("yes", null, isPhysicalConfirmation = true))
        assertFalse(ActionPolicyEngine.validateConfirmation("yes", "", isPhysicalConfirmation = true))
        assertFalse(ActionPolicyEngine.validateConfirmation("yes", "unknown-transaction", isPhysicalConfirmation = true))
    }

    @Test
    fun `non-affirmative utterance is rejected without biometric or physical proof`() {
        val transaction = AutomationSessionCoordinator.startTransaction("session-1", "SEND_SMS", null)

        assertFalse(ActionPolicyEngine.validateConfirmation("nope", transaction.transactionId))
    }

    @Test
    fun `biometric proof authorises a pending transaction`() {
        val transaction = AutomationSessionCoordinator.startTransaction("session-1", "DELETE_FILE", null)

        assertTrue(
            ActionPolicyEngine.validateConfirmation(
                utterance = "unrelated speech",
                pendingTransactionId = transaction.transactionId,
                isBiometricVerified = true
            )
        )
    }

    @Test
    fun `expired transactions cannot be confirmed and are cancelled`() {
        val transaction = AutomationSessionCoordinator.startTransaction(
            "session-1", "SEND_SMS", null, timeoutMs = -1L
        )

        val accepted = ActionPolicyEngine.validateConfirmation(
            utterance = "",
            pendingTransactionId = transaction.transactionId,
            isPhysicalConfirmation = true
        )

        assertFalse(accepted)
        assertEquals(null, AutomationSessionCoordinator.getTransaction(transaction.transactionId))
    }

    @Test
    fun `terminal transactions cannot be confirmed`() {
        val transaction = AutomationSessionCoordinator.startTransaction("session-1", "SEND_SMS", null)
        AutomationSessionCoordinator.updateStatus(
            transaction.transactionId,
            expo.modules.agenttools.automation.AutomationTransaction.TransactionStatus.SUCCEEDED
        )

        assertFalse(
            ActionPolicyEngine.validateConfirmation(
                utterance = "",
                pendingTransactionId = transaction.transactionId,
                isPhysicalConfirmation = true
            )
        )
    }
}
