package com.localagent.voice

import android.util.Log
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Authoritative Voice State Machine for Local Android Voice Agent.
 *
 * Implements the strict 8-state model and exact transitions defined in the production architecture:
 * IDLE -> STARTING -> LISTENING -> THINKING -> SPEAKING -> INTERRUPTED -> STOPPING -> ERROR
 */
class VoiceStateMachine(
    private val onStateChangedListener: ((fromState: VoiceState, toState: VoiceState, event: VoiceEvent) -> Unit)? = null
) {
    companion object {
        private const val TAG = "VoiceStateMachine"
    }

    enum class StateName {
        IDLE,
        STARTING,
        LISTENING,
        THINKING,
        SPEAKING,
        INTERRUPTED,
        STOPPING,
        ERROR
    }

    sealed class VoiceState(val name: StateName) {
        object Idle : VoiceState(StateName.IDLE)
        object Starting : VoiceState(StateName.STARTING)
        data class Listening(val sessionId: String) : VoiceState(StateName.LISTENING)
        data class Thinking(
            val sessionId: String,
            val transcript: String,
            val generationId: Long
        ) : VoiceState(StateName.THINKING)
        data class Speaking(
            val sessionId: String,
            val generationId: Long,
            val responseText: String = ""
        ) : VoiceState(StateName.SPEAKING)
        data class Interrupted(
            val sessionId: String,
            val previousState: StateName,
            val generationId: Long
        ) : VoiceState(StateName.INTERRUPTED)
        data class Stopping(val reason: String = "User requested stop") : VoiceState(StateName.STOPPING)
        data class Error(
            val code: String,
            val message: String,
            val recoverable: Boolean = true
        ) : VoiceState(StateName.ERROR)

        override fun toString(): String = name.name
    }

    sealed class VoiceEvent {
        data class StartVoiceSession(val sessionId: String) : VoiceEvent()
        object AudioReady : VoiceEvent()
        data class InitializationFailure(val error: String) : VoiceEvent()
        data class FinalTranscript(val text: String, val generationId: Long) : VoiceEvent()
        object StopSession : VoiceEvent()
        object StopRequested : VoiceEvent()
        data class ResponseAvailable(val responseText: String = "") : VoiceEvent()
        object UserStartsSpeaking : VoiceEvent()
        data class ModelFailure(val error: String) : VoiceEvent()
        object ResponseCompleted : VoiceEvent()
        data class PlaybackFailure(val error: String) : VoiceEvent()
        object CancellationCompleted : VoiceEvent()
        data class NewTranscriptReady(val text: String, val generationId: Long) : VoiceEvent()
        object RecoverySuccessful : VoiceEvent()
        object ResourcesReleased : VoiceEvent()

        override fun toString(): String = this.javaClass.simpleName
    }

    private val _stateFlow = MutableStateFlow<VoiceState>(VoiceState.Idle)
    val stateFlow: StateFlow<VoiceState> = _stateFlow.asStateFlow()

    @Volatile
    var currentState: VoiceState = VoiceState.Idle
        private set

    private val listeners = CopyOnWriteArrayList<(from: VoiceState, to: VoiceState, event: VoiceEvent) -> Unit>()

    init {
        onStateChangedListener?.let { listeners.add(it) }
    }

    fun addListener(listener: (from: VoiceState, to: VoiceState, event: VoiceEvent) -> Unit) {
        listeners.add(listener)
    }

    fun removeListener(listener: (from: VoiceState, to: VoiceState, event: VoiceEvent) -> Unit) {
        listeners.remove(listener)
    }

    /**
     * Atomically validates and transitions the state machine.
     * All state transitions are serialized and logged.
     *
     * @return true if the transition succeeded, false if rejected as an invalid state transition.
     */
    @Synchronized
    fun transition(event: VoiceEvent): Boolean {
        val current = currentState
        val next = calculateNextState(current, event)

        if (next == null) {
            Log.w(TAG, "Invalid state transition rejected: state=${current.name} event=$event")
            return false
        }

        if (next == current) {
            Log.d(TAG, "Idempotent state transition ignored: state=${current.name}")
            return true
        }

        currentState = next
        _stateFlow.value = next
        Log.i(TAG, "State transition: ${current.name} -> ${next.name} via $event")

        for (listener in listeners) {
            try {
                listener(current, next, event)
            } catch (t: Throwable) {
                Log.e(TAG, "Error in state transition listener", t)
            }
        }
        return true
    }

    /**
     * Enforces the exact state transition rules:
     *
     * IDLE -> STARTING: Start voice session
     * STARTING -> LISTENING: Audio ready
     * STARTING -> ERROR: Initialization failure
     *
     * LISTENING -> THINKING: Final transcript
     * LISTENING -> IDLE: Stop session
     * LISTENING -> STOPPING: Stop requested
     *
     * THINKING -> SPEAKING: Response available
     * THINKING -> INTERRUPTED: User starts speaking
     * THINKING -> ERROR: Model failure
     * THINKING -> STOPPING: Stop requested
     *
     * SPEAKING -> LISTENING: Response completed
     * SPEAKING -> INTERRUPTED: User starts speaking
     * SPEAKING -> ERROR: Playback failure
     * SPEAKING -> STOPPING: Stop requested
     *
     * INTERRUPTED -> LISTENING: Cancellation completed
     * INTERRUPTED -> THINKING: New transcript ready
     *
     * ERROR -> LISTENING: Recovery successful
     * ERROR -> IDLE: Stop session
     *
     * STOPPING -> IDLE: Resources released
     */
    private fun calculateNextState(current: VoiceState, event: VoiceEvent): VoiceState? {
        return when (current) {
            is VoiceState.Idle -> when (event) {
                is VoiceEvent.StartVoiceSession -> VoiceState.Starting
                else -> null
            }

            is VoiceState.Starting -> when (event) {
                is VoiceEvent.AudioReady -> {
                    // Start in listening with default session if none set
                    VoiceState.Listening(sessionId = "sess-${System.currentTimeMillis()}")
                }
                is VoiceEvent.InitializationFailure -> VoiceState.Error(
                    code = "INIT_FAILED",
                    message = event.error,
                    recoverable = true
                )
                is VoiceEvent.StopSession, is VoiceEvent.StopRequested -> VoiceState.Idle
                else -> null
            }

            is VoiceState.Listening -> when (event) {
                is VoiceEvent.FinalTranscript -> VoiceState.Thinking(
                    sessionId = current.sessionId,
                    transcript = event.text,
                    generationId = event.generationId
                )
                is VoiceEvent.StopSession -> VoiceState.Idle
                is VoiceEvent.StopRequested -> VoiceState.Stopping("Stop requested by user")
                is VoiceEvent.UserStartsSpeaking -> current // Keep listening; voice activity confirmed
                else -> null
            }

            is VoiceState.Thinking -> when (event) {
                is VoiceEvent.ResponseAvailable -> VoiceState.Speaking(
                    sessionId = current.sessionId,
                    generationId = current.generationId,
                    responseText = event.responseText
                )
                is VoiceEvent.UserStartsSpeaking -> VoiceState.Interrupted(
                    sessionId = current.sessionId,
                    previousState = StateName.THINKING,
                    generationId = current.generationId
                )
                is VoiceEvent.ModelFailure -> VoiceState.Error(
                    code = "MODEL_FAILURE",
                    message = event.error,
                    recoverable = true
                )
                is VoiceEvent.StopRequested -> VoiceState.Stopping("Stop requested during thinking")
                is VoiceEvent.StopSession -> VoiceState.Idle
                else -> null
            }

            is VoiceState.Speaking -> when (event) {
                is VoiceEvent.ResponseCompleted -> VoiceState.Listening(sessionId = current.sessionId)
                is VoiceEvent.UserStartsSpeaking -> VoiceState.Interrupted(
                    sessionId = current.sessionId,
                    previousState = StateName.SPEAKING,
                    generationId = current.generationId
                )
                is VoiceEvent.PlaybackFailure -> VoiceState.Error(
                    code = "PLAYBACK_FAILURE",
                    message = event.error,
                    recoverable = true
                )
                is VoiceEvent.StopRequested -> VoiceState.Stopping("Stop requested during speech playback")
                is VoiceEvent.StopSession -> VoiceState.Idle
                else -> null
            }

            is VoiceState.Interrupted -> when (event) {
                is VoiceEvent.CancellationCompleted -> VoiceState.Listening(sessionId = current.sessionId)
                is VoiceEvent.NewTranscriptReady -> VoiceState.Thinking(
                    sessionId = current.sessionId,
                    transcript = event.text,
                    generationId = event.generationId
                )
                is VoiceEvent.StopRequested -> VoiceState.Stopping("Stop requested during interruption")
                is VoiceEvent.StopSession -> VoiceState.Idle
                is VoiceEvent.UserStartsSpeaking -> current // Redundant onset while already interrupted
                else -> null
            }

            is VoiceState.Stopping -> when (event) {
                is VoiceEvent.ResourcesReleased, is VoiceEvent.StopSession -> VoiceState.Idle
                else -> null
            }

            is VoiceState.Error -> when (event) {
                is VoiceEvent.RecoverySuccessful -> VoiceState.Listening(sessionId = "recovery-${System.currentTimeMillis()}")
                is VoiceEvent.StopSession, is VoiceEvent.StopRequested, is VoiceEvent.ResourcesReleased -> VoiceState.Idle
                is VoiceEvent.StartVoiceSession -> VoiceState.Starting
                else -> null
            }
        }
    }

    /**
     * Resets the state machine immediately to IDLE. Used for catastrophic recovery.
     */
    @Synchronized
    fun resetToIdle() {
        val prev = currentState
        currentState = VoiceState.Idle
        _stateFlow.value = VoiceState.Idle
        Log.w(TAG, "Forced reset to IDLE from ${prev.name}")
        for (listener in listeners) {
            listener(prev, VoiceState.Idle, VoiceEvent.ResourcesReleased)
        }
    }
}
