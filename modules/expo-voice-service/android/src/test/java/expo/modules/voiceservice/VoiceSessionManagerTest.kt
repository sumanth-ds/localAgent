package expo.modules.voiceservice

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("VoiceSessionManager native conversation state machine")
class VoiceSessionManagerTest {

    private val events = mutableListOf<Pair<String, Map<String, Any?>>>()

    private fun manager() = VoiceSessionManager(mockkContext(), eventCallback = { name, payload ->
        events.add(name to payload)
    })

    private fun mockkContext() = io.mockk.mockk<android.content.Context>(relaxed = true)

    private fun conversationStateOf(manager: VoiceSessionManager) = manager.getSnapshot().conversationState

    @Test
    fun `starting a session arms capture and listening`() {
        val manager = manager()

        val sessionId = manager.startSession(continuous = true, triggerSource = "WAKE_WORD")

        assertTrue(sessionId.isNotBlank())
        val snapshot = manager.getSnapshot()
        assertEquals(VoiceSessionManager.SessionLifecycleState.ACTIVE, snapshot.lifecycleState)
        assertEquals(VoiceSessionManager.ConversationState.LISTENING, snapshot.conversationState)
        assertEquals(VoiceSessionManager.AudioEngineState.CAPTURING, snapshot.audioEngineState)
        assertEquals("WAKE_WORD", events.first { it.first == "onSessionStarted" }.second["triggerSource"])
    }

    @Test
    fun `each session receives a unique identifier`() {
        val manager = manager()

        val first = manager.startSession()
        val second = manager.startSession()

        assertNotEquals(first, second)
    }

    @Test
    fun `speech endpoint only advances while listening`() {
        val manager = manager()
        manager.startSession()

        manager.onSpeechEndpointReached()
        assertEquals(VoiceSessionManager.ConversationState.TRANSCRIBING, conversationStateOf(manager))

        manager.onSpeechEndpointReached()
        assertEquals(VoiceSessionManager.ConversationState.TRANSCRIBING, conversationStateOf(manager))
        assertEquals(1, events.count { it.first == "onSpeechEndpoint" })
    }

    @Test
    fun `final transcript moves transcription into processing`() {
        val manager = manager()
        manager.startSession()
        manager.onSpeechEndpointReached()

        manager.onTranscriptionReady("set an alarm for 7am", isFinal = true)

        val snapshot = manager.getSnapshot()
        assertEquals(VoiceSessionManager.ConversationState.PROCESSING, snapshot.conversationState)
        assertEquals("set an alarm for 7am", snapshot.lastUtteranceText)
    }

    @Test
    fun `partial transcript does not advance the state machine`() {
        val manager = manager()
        manager.startSession()
        manager.onSpeechEndpointReached()

        manager.onTranscriptionReady("set an", isFinal = false)

        assertEquals(VoiceSessionManager.ConversationState.TRANSCRIBING, conversationStateOf(manager))
    }

    @Test
    fun `continuous mode re-arms listening after speech completes`() {
        val manager = manager()
        manager.startSession(continuous = true)

        manager.onSpeakingStarted()
        assertEquals(VoiceSessionManager.AudioEngineState.PLAYING, manager.getSnapshot().audioEngineState)
        manager.onSpeakingCompleted()

        val snapshot = manager.getSnapshot()
        assertEquals(VoiceSessionManager.ConversationState.LISTENING, snapshot.conversationState)
        assertEquals(VoiceSessionManager.AudioEngineState.CAPTURING, snapshot.audioEngineState)
        assertTrue(events.any { it.first == "onReadyToListen" })
    }

    @Test
    fun `non-continuous mode returns to idle after speech completes`() {
        val manager = manager()
        manager.startSession(continuous = false)
        manager.onSpeakingStarted()

        manager.onSpeakingCompleted()

        assertEquals(VoiceSessionManager.ConversationState.IDLE, conversationStateOf(manager))
        assertFalse(events.any { it.first == "onReadyToListen" })
    }

    @Test
    fun `pending transaction moves to confirmation instead of re-arming listening`() {
        val manager = manager()
        manager.startSession()
        manager.setWaitingForConfirmation("tx-42")
        manager.onSpeakingStarted()

        manager.onSpeakingCompleted()

        val snapshot = manager.getSnapshot()
        assertEquals(VoiceSessionManager.ConversationState.WAITING_FOR_CONFIRMATION, snapshot.conversationState)
        assertEquals("tx-42", snapshot.activeTransactionId)
    }

    @Test
    fun `clearing confirmation resumes listening and drops the transaction`() {
        val manager = manager()
        manager.startSession()
        manager.setWaitingForConfirmation("tx-42")

        manager.clearConfirmation()

        val snapshot = manager.getSnapshot()
        assertEquals(VoiceSessionManager.ConversationState.LISTENING, snapshot.conversationState)
        assertEquals(null, snapshot.activeTransactionId)
    }

    @Test
    fun `stopping a session terminates it and clears identifiers`() {
        val manager = manager()
        manager.startSession()

        manager.stopSession("user pressed stop")

        val snapshot = manager.getSnapshot()
        assertEquals(VoiceSessionManager.SessionLifecycleState.TERMINATED, snapshot.lifecycleState)
        assertEquals(VoiceSessionManager.ConversationState.IDLE, snapshot.conversationState)
        assertEquals(VoiceSessionManager.AudioEngineState.STOPPED, snapshot.audioEngineState)
        assertEquals("", snapshot.sessionId)
        assertEquals("user pressed stop", events.last { it.first == "onSessionStopped" }.second["reason"])
    }

    @Test
    fun `event callback failures never break the state machine`() {
        val manager = VoiceSessionManager(mockkContext()) { _, _ -> throw IllegalStateException("listener down") }

        manager.startSession()

        assertEquals(VoiceSessionManager.ConversationState.LISTENING, conversationStateOf(manager))
    }

    @Test
    fun `barge-in flag resets when speaking starts`() {
        val manager = manager()
        manager.startSession()

        manager.onSpeakingStarted()

        assertFalse(manager.getSnapshot().isBargeInActive)
    }
}
