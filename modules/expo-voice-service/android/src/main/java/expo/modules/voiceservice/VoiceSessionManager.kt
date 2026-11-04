package expo.modules.voiceservice

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * Native Authoritative Voice Session Manager (Subsystem 2 & Subsystem 3).
 *
 * Runs inside the Android native process (VoiceForegroundService) to guarantee that
 * background execution, conversation state, audio capture, and cancellation remain alive
 * even if the React Native / JS runtime is backgrounded, paused, or suspended.
 */
class VoiceSessionManager(
    private val context: Context,
    private val eventCallback: (event: String, payload: Map<String, Any?>) -> Unit = { _, _ -> }
) {
    companion object {
        private const val TAG = "VoiceSessionManager"
        const val DEFAULT_INACTIVITY_TIMEOUT_MS = 7_000L
        const val SPEECH_ENDPOINT_SILENCE_MS = 450L
    }

    enum class SessionLifecycleState {
        CREATED,
        INITIALIZING,
        ACTIVE,
        STOPPING,
        TERMINATED,
        FAILED
    }

    enum class ConversationState {
        IDLE,
        LISTENING,
        TRANSCRIBING,
        PROCESSING,
        SPEAKING,
        WAITING_FOR_CONFIRMATION
    }

    enum class AudioEngineState {
        STOPPED,
        CAPTURING,
        PLAYING,
        MUTED
    }

    enum class ToolExecutionState {
        IDLE,
        VALIDATING,
        EXECUTING,
        VERIFYING,
        SUCCEEDED,
        FAILED
    }

    data class SessionSnapshot(
        val sessionId: String,
        val lifecycleState: SessionLifecycleState,
        val conversationState: ConversationState,
        val audioEngineState: AudioEngineState,
        val toolExecutionState: ToolExecutionState,
        val activeTransactionId: String?,
        val continuousMode: Boolean,
        val lastUtteranceText: String?,
        val isBargeInActive: Boolean
    )

    private val mainHandler = Handler(Looper.getMainLooper())
    private var currentSessionId: String? = null
    private var lifecycleState = SessionLifecycleState.CREATED
    private var conversationState = ConversationState.IDLE
    private var audioEngineState = AudioEngineState.STOPPED
    private var toolExecutionState = ToolExecutionState.IDLE

    var speechEndpointSilenceMs: Long = SPEECH_ENDPOINT_SILENCE_MS
    private var activeTransactionId: String? = null
    private var continuousMode = true
    private var lastUtteranceText: String? = null
    private val isBargeInActive = AtomicBoolean(false)

    private val inactivityRunnable = Runnable {
        Log.i(TAG, "Inactivity timeout fired in state: $conversationState")
        if (conversationState == ConversationState.LISTENING) {
            transitionConversation(ConversationState.IDLE, "Inactivity timeout reached")
        }
    }

    @Synchronized
    fun startSession(continuous: Boolean = true, triggerSource: String = "MANUAL"): String {
        val newSessionId = UUID.randomUUID().toString()
        currentSessionId = newSessionId
        continuousMode = continuous
        lifecycleState = SessionLifecycleState.INITIALIZING
        toolExecutionState = ToolExecutionState.IDLE
        activeTransactionId = null
        lastUtteranceText = null

        Log.i(TAG, "Starting new VoiceSession: $newSessionId, trigger=$triggerSource")

        lifecycleState = SessionLifecycleState.ACTIVE
        transitionAudioEngine(AudioEngineState.CAPTURING)
        transitionConversation(ConversationState.LISTENING, "Session started via $triggerSource")

        emitEvent("onSessionStarted", mapOf(
            "sessionId" to newSessionId,
            "triggerSource" to triggerSource,
            "continuous" to continuousMode
        ))

        resetInactivityTimer()
        return newSessionId
    }

    @Synchronized
    fun onSpeechDetected() {
        cancelInactivityTimer()
        if (conversationState == ConversationState.SPEAKING) {
            Log.i(TAG, "Barge-in detected during SPEAKING! Interrupting TTS and transitioning to LISTENING.")
            isBargeInActive.set(true)
            emitEvent("onBargeInTriggered", mapOf("sessionId" to currentSessionId))
            transitionConversation(ConversationState.LISTENING, "Barge-in speech detected")
        }
    }

    @Synchronized
    fun onSpeechEndpointReached() {
        if (conversationState == ConversationState.LISTENING) {
            Log.i(TAG, "Speech endpoint reached. Transitioning LISTENING -> TRANSCRIBING.")
            transitionConversation(ConversationState.TRANSCRIBING, "VAD silence endpoint detected")
            emitEvent("onSpeechEndpoint", mapOf("sessionId" to currentSessionId))
        }
    }

    @Synchronized
    fun onTranscriptionReady(transcript: String, isFinal: Boolean = true) {
        lastUtteranceText = transcript
        emitEvent("onTranscription", mapOf(
            "sessionId" to currentSessionId,
            "text" to transcript,
            "isFinal" to isFinal
        ))

        if (isFinal && conversationState == ConversationState.TRANSCRIBING) {
            transitionConversation(ConversationState.PROCESSING, "Transcript ready: $transcript")
        }
    }

    @Synchronized
    fun onSpeakingStarted() {
        isBargeInActive.set(false)
        cancelInactivityTimer()
        transitionAudioEngine(AudioEngineState.PLAYING)
        transitionConversation(ConversationState.SPEAKING, "TTS synthesis playback started")
    }

    @Synchronized
    fun onSpeakingCompleted() {
        if (conversationState == ConversationState.SPEAKING) {
            transitionAudioEngine(AudioEngineState.CAPTURING)
            if (activeTransactionId != null) {
                transitionConversation(ConversationState.WAITING_FOR_CONFIRMATION, "Awaiting confirmation for tx: $activeTransactionId")
            } else if (continuousMode) {
                transitionConversation(ConversationState.LISTENING, "Continuous hands-free loop re-armed")
                resetInactivityTimer()
                // FIX ISSUE-009: Emit a dedicated event so the TS layer knows to restart
                // speech recognition. Previously the native state transitioned to LISTENING
                // but no audio capture was actually started.
                emitEvent("onReadyToListen", mapOf("sessionId" to currentSessionId))
            } else {
                transitionConversation(ConversationState.IDLE, "Session non-continuous, returning to IDLE")
            }
        }
    }

    @Synchronized
    fun setWaitingForConfirmation(transactionId: String) {
        activeTransactionId = transactionId
        transitionConversation(ConversationState.WAITING_FOR_CONFIRMATION, "Pending confirmation for $transactionId")
    }

    @Synchronized
    fun clearConfirmation() {
        activeTransactionId = null
        if (conversationState == ConversationState.WAITING_FOR_CONFIRMATION) {
            transitionConversation(ConversationState.LISTENING, "Confirmation cleared")
            resetInactivityTimer()
        }
    }

    @Synchronized
    fun stopSession(reason: String = "User requested stop") {
        Log.i(TAG, "Stopping session $currentSessionId: $reason")
        cancelInactivityTimer()
        lifecycleState = SessionLifecycleState.STOPPING
        transitionAudioEngine(AudioEngineState.STOPPED)
        transitionConversation(ConversationState.IDLE, reason)
        toolExecutionState = ToolExecutionState.IDLE
        lifecycleState = SessionLifecycleState.TERMINATED

        emitEvent("onSessionStopped", mapOf(
            "sessionId" to currentSessionId,
            "reason" to reason
        ))
        currentSessionId = null
    }

    fun getSnapshot(): SessionSnapshot {
        return SessionSnapshot(
            sessionId = currentSessionId ?: "",
            lifecycleState = lifecycleState,
            conversationState = conversationState,
            audioEngineState = audioEngineState,
            toolExecutionState = toolExecutionState,
            activeTransactionId = activeTransactionId,
            continuousMode = continuousMode,
            lastUtteranceText = lastUtteranceText,
            isBargeInActive = isBargeInActive.get()
        )
    }

    private fun transitionConversation(nextState: ConversationState, reason: String) {
        val prevState = conversationState
        conversationState = nextState
        Log.i(TAG, "ConversationState: $prevState -> $nextState ($reason)")
        emitEvent("onConversationStateChanged", mapOf(
            "sessionId" to currentSessionId,
            "previousState" to prevState.name,
            "currentState" to nextState.name,
            "reason" to reason
        ))
    }

    private fun transitionAudioEngine(nextState: AudioEngineState) {
        val prevState = audioEngineState
        audioEngineState = nextState
        Log.i(TAG, "AudioEngineState: $prevState -> $nextState")
        emitEvent("onAudioEngineStateChanged", mapOf(
            "sessionId" to currentSessionId,
            "previousState" to prevState.name,
            "currentState" to nextState.name
        ))
    }

    private fun resetInactivityTimer() {
        cancelInactivityTimer()
        mainHandler.postDelayed(inactivityRunnable, DEFAULT_INACTIVITY_TIMEOUT_MS)
    }

    private fun cancelInactivityTimer() {
        mainHandler.removeCallbacks(inactivityRunnable)
    }

    private fun emitEvent(name: String, payload: Map<String, Any?>) {
        try {
            eventCallback(name, payload)
        } catch (e: Exception) {
            Log.w(TAG, "Error emitting event $name: ${e.message}")
        }
    }
}
