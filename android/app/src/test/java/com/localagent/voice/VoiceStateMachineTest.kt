package com.localagent.voice

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("VoiceStateMachine authoritative conversation state model")
class VoiceStateMachineTest {

    private fun startedListening(): VoiceStateMachine {
        val machine = VoiceStateMachine()
        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.StartVoiceSession("session-1")))
        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.AudioReady))
        return machine
    }

    @Test
    fun `machine starts idle and publishes the initial state`() {
        val machine = VoiceStateMachine()

        assertSame(VoiceStateMachine.VoiceState.Idle, machine.currentState)
        assertSame(VoiceStateMachine.VoiceState.Idle, machine.stateFlow.value)
    }

    @Test
    fun `happy path walks idle to speaking and back to listening`() {
        val machine = VoiceStateMachine()

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.StartVoiceSession("session-1")))
        assertSame(VoiceStateMachine.StateName.STARTING, machine.currentState.name)

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.AudioReady))
        assertSame(VoiceStateMachine.StateName.LISTENING, machine.currentState.name)

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.FinalTranscript("set a timer", 7L)))
        val thinking = machine.currentState as VoiceStateMachine.VoiceState.Thinking
        assertEquals("set a timer", thinking.transcript)
        assertEquals(7L, thinking.generationId)

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.ResponseAvailable("Timer set")))
        val speaking = machine.currentState as VoiceStateMachine.VoiceState.Speaking
        assertEquals("Timer set", speaking.responseText)

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.ResponseCompleted))
        assertSame(VoiceStateMachine.StateName.LISTENING, machine.currentState.name)
    }

    @Test
    fun `invalid transition is rejected without mutating state`() {
        val machine = VoiceStateMachine()

        assertFalse(machine.transition(VoiceStateMachine.VoiceEvent.ResponseCompleted))
        assertSame(VoiceStateMachine.VoiceState.Idle, machine.currentState)
    }

    @Test
    fun `duplicate session start while listening is rejected`() {
        val machine = startedListening()
        val sessionId = (machine.currentState as VoiceStateMachine.VoiceState.Listening).sessionId

        assertFalse(machine.transition(VoiceStateMachine.VoiceEvent.StartVoiceSession("session-2")))
        assertEquals(sessionId, (machine.currentState as VoiceStateMachine.VoiceState.Listening).sessionId)
    }

    @Test
    fun `speech onset while listening keeps the same state instance`() {
        val machine = startedListening()
        val before = machine.currentState

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.UserStartsSpeaking))
        assertSame(before, machine.currentState)
    }

    @Test
    fun `initialization failure is recoverable and recovery resumes listening`() {
        val machine = VoiceStateMachine()
        machine.transition(VoiceStateMachine.VoiceEvent.StartVoiceSession("session-1"))

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.InitializationFailure("mic busy")))
        val error = machine.currentState as VoiceStateMachine.VoiceState.Error
        assertEquals("INIT_FAILED", error.code)
        assertEquals("mic busy", error.message)
        assertTrue(error.recoverable)

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.RecoverySuccessful))
        assertSame(VoiceStateMachine.StateName.LISTENING, machine.currentState.name)
    }

    @Test
    fun `model failure during thinking surfaces a model error`() {
        val machine = startedListening()
        machine.transition(VoiceStateMachine.VoiceEvent.FinalTranscript("hello", 1L))

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.ModelFailure("out of memory")))

        val error = machine.currentState as VoiceStateMachine.VoiceState.Error
        assertEquals("MODEL_FAILURE", error.code)
        assertEquals("out of memory", error.message)
    }

    @Test
    fun `barge-in during thinking records the interrupted previous state`() {
        val machine = startedListening()
        machine.transition(VoiceStateMachine.VoiceEvent.FinalTranscript("tell me a story", 3L))

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.UserStartsSpeaking))
        val interrupted = machine.currentState as VoiceStateMachine.VoiceState.Interrupted
        assertEquals(VoiceStateMachine.StateName.THINKING, interrupted.previousState)
        assertEquals(3L, interrupted.generationId)

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.NewTranscriptReady("stop", 4L)))
        val thinking = machine.currentState as VoiceStateMachine.VoiceState.Thinking
        assertEquals("stop", thinking.transcript)
        assertEquals(4L, thinking.generationId)
    }

    @Test
    fun `barge-in during speaking returns to listening after cancellation`() {
        val machine = startedListening()
        machine.transition(VoiceStateMachine.VoiceEvent.FinalTranscript("hello", 1L))
        machine.transition(VoiceStateMachine.VoiceEvent.ResponseAvailable("hi there"))
        val speakingSession = (machine.currentState as VoiceStateMachine.VoiceState.Speaking).sessionId

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.UserStartsSpeaking))
        val interrupted = machine.currentState as VoiceStateMachine.VoiceState.Interrupted
        assertEquals(VoiceStateMachine.StateName.SPEAKING, interrupted.previousState)

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.CancellationCompleted))
        assertEquals(
            speakingSession,
            (machine.currentState as VoiceStateMachine.VoiceState.Listening).sessionId
        )
    }

    @Test
    fun `stop request drains through stopping to idle`() {
        val machine = startedListening()

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.StopRequested))
        assertSame(VoiceStateMachine.StateName.STOPPING, machine.currentState.name)

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.ResourcesReleased))
        assertSame(VoiceStateMachine.VoiceState.Idle, machine.currentState)
    }

    @Test
    fun `stop session from listening returns directly to idle`() {
        val machine = startedListening()

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.StopSession))

        assertSame(VoiceStateMachine.VoiceState.Idle, machine.currentState)
    }

    @Test
    fun `playback failure during speaking is reported`() {
        val machine = startedListening()
        machine.transition(VoiceStateMachine.VoiceEvent.FinalTranscript("hello", 1L))
        machine.transition(VoiceStateMachine.VoiceEvent.ResponseAvailable("hi"))

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.PlaybackFailure("audio route lost")))

        val error = machine.currentState as VoiceStateMachine.VoiceState.Error
        assertEquals("PLAYBACK_FAILURE", error.code)
        assertEquals("audio route lost", error.message)
    }

    @Test
    fun `listeners receive the from target and event tuple`() {
        val transitions = mutableListOf<Triple<String, String, String>>()
        val machine = VoiceStateMachine { from, to, event ->
            transitions.add(Triple(from.name.name, to.name.name, event.toString()))
        }

        machine.transition(VoiceStateMachine.VoiceEvent.StartVoiceSession("session-1"))
        machine.transition(VoiceStateMachine.VoiceEvent.AudioReady)

        assertEquals(
            listOf(
                Triple("IDLE", "STARTING", "StartVoiceSession(sessionId=session-1)"),
                Triple("STARTING", "LISTENING", "AudioReady")
            ),
            transitions
        )
    }

    @Test
    fun `a throwing listener cannot break the state machine`() {
        val machine = VoiceStateMachine { _, _, _ -> throw IllegalStateException("listener down") }
        var observed = 0
        machine.addListener { _, _, _ -> observed++ }

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.StartVoiceSession("session-1")))

        assertSame(VoiceStateMachine.StateName.STARTING, machine.currentState.name)
        assertEquals(1, observed)
    }

    @Test
    fun `removed listeners stop receiving transitions`() {
        val machine = VoiceStateMachine()
        var observed = 0
        val listener: (VoiceStateMachine.VoiceState, VoiceStateMachine.VoiceState, VoiceStateMachine.VoiceEvent) -> Unit =
            { _, _, _ -> observed++ }
        machine.addListener(listener)
        machine.removeListener(listener)

        machine.transition(VoiceStateMachine.VoiceEvent.StartVoiceSession("session-1"))

        assertEquals(0, observed)
    }

    @Test
    fun `forced reset publishes idle to the flow and listeners`() {
        val machine = startedListening()
        val transitions = mutableListOf<String>()
        machine.addListener { _, to, event -> transitions.add("${to.name.name}:${event}") }

        machine.resetToIdle()

        assertSame(VoiceStateMachine.VoiceState.Idle, machine.currentState)
        assertSame(VoiceStateMachine.VoiceState.Idle, machine.stateFlow.value)
        assertEquals(listOf("IDLE:ResourcesReleased"), transitions)
    }

    @Test
    fun `error recovery is also reachable from an active error state`() {
        val machine = VoiceStateMachine()
        machine.transition(VoiceStateMachine.VoiceEvent.StartVoiceSession("session-1"))
        machine.transition(VoiceStateMachine.VoiceEvent.InitializationFailure("boom"))

        assertTrue(machine.transition(VoiceStateMachine.VoiceEvent.StopSession))
        assertSame(VoiceStateMachine.VoiceState.Idle, machine.currentState)
    }
}
