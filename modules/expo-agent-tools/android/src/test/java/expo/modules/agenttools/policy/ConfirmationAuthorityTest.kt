package expo.modules.agenttools.policy

import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class ConfirmationAuthorityTest {

    @BeforeEach
    fun setUp() {
        ConfirmationAuthority.clearForTesting()
    }

    @AfterEach
    fun tearDown() {
        ConfirmationAuthority.clearForTesting()
    }

    @Test
    fun `atomic consumption allows only one winner and rejects replay`() {
        val challenge = ConfirmationAuthority.issueChallenge(
            requestId = "req-1",
            taskId = "task-1",
            app = "whatsapp",
            packageName = "com.whatsapp",
            operation = "SEND_WHATSAPP",
            target = "Srimanth",
            parametersJson = """{"message":"Hello"}"""
        )

        val first = ConfirmationAuthority.consumeChallenge(challenge.confirmationId, challenge.actionHash)
        val second = ConfirmationAuthority.consumeChallenge(challenge.confirmationId, challenge.actionHash)

        assertTrue(first.valid)
        assertEquals(ConfirmationAuthority.ChallengeState.CONSUMED, first.state)
        assertFalse(second.valid)
        assertEquals(ConfirmationAuthority.ChallengeState.CONSUMED, second.state)
    }

    @Test
    fun `modified parameters invalidate challenge at consumption and execution boundary`() {
        val challenge = ConfirmationAuthority.issueChallenge(
            requestId = "req-2",
            taskId = "task-2",
            app = "whatsapp",
            packageName = "com.whatsapp",
            operation = "SEND_WHATSAPP",
            target = "Srimanth",
            parametersJson = """{"message":"Hello"}"""
        )

        val alteredHash = ConfirmationAuthority.computeActionHash(
            app = "whatsapp",
            packageName = "com.whatsapp",
            operation = "SEND_WHATSAPP",
            target = "Srimanth",
            parametersJson = """{"message":"Transfer 1000"}"""
        )
        assertNotEquals(challenge.actionHash, alteredHash)

        val consumeAltered = ConfirmationAuthority.consumeChallenge(challenge.confirmationId, alteredHash)
        assertFalse(consumeAltered.valid)
        assertEquals(ConfirmationAuthority.ChallengeState.REVOKED, consumeAltered.state)

        val execCheck = ConfirmationAuthority.validateConsumedForExecution(
            confirmationId = challenge.confirmationId,
            taskId = "task-2",
            requestId = "req-2",
            app = "whatsapp",
            packageName = "com.whatsapp",
            operation = "SEND_WHATSAPP",
            target = "Srimanth",
            parametersJson = """{"message":"Hello"}"""
        )
        assertFalse(execCheck.valid)
    }

    @Test
    fun `revoking for task invalidates issued challenges`() {
        val challenge = ConfirmationAuthority.issueChallenge(
            requestId = "req-3",
            taskId = "task-3",
            app = "sms",
            packageName = null,
            operation = "SEND_SMS",
            target = "+911234567890",
            parametersJson = """{"message":"Hi"}"""
        )

        val revoked = ConfirmationAuthority.revokeForTask("task-3")
        assertEquals(1, revoked)
        assertFalse(ConfirmationAuthority.consumeChallenge(challenge.confirmationId, challenge.actionHash).valid)
    }
}
