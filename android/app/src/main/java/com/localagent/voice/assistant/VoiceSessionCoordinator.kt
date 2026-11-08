package com.localagent.voice.assistant

import android.content.Context
import android.util.Log
import com.localagent.voice.VoiceSessionManager
import java.util.UUID
import java.util.concurrent.atomic.AtomicReference

enum class InvocationSource {
    IN_APP,
    SYSTEM_ASSISTANT
}

data class VoiceSessionHandle(
    val sessionId: String,
    val source: InvocationSource,
    val createdAtMillis: Long = System.currentTimeMillis()
)

interface VoiceSessionCoordinator {
    fun createSession(source: InvocationSource): VoiceSessionHandle
    fun startListening(sessionId: String): Boolean
    fun stopListening(sessionId: String)
    fun interrupt(sessionId: String)
    fun endSession(sessionId: String, reason: String)
    fun getActiveSession(): VoiceSessionHandle?
}

/**
 * Single authoritative session coordinator managing in-app and system assistant invocations.
 * Enforces mutual exclusion: only one session owns AudioRecord at any given time.
 */
class DefaultVoiceSessionCoordinator private constructor(
    private val context: Context
) : VoiceSessionCoordinator {

    companion object {
        private const val TAG = "VoiceSessionCoord"
        private var instance: DefaultVoiceSessionCoordinator? = null

        @Synchronized
        fun getInstance(context: Context): DefaultVoiceSessionCoordinator {
            return instance ?: DefaultVoiceSessionCoordinator(context.applicationContext).also {
                instance = it
            }
        }
    }

    private val activeSessionRef = AtomicReference<VoiceSessionHandle?>(null)
    private val voiceSessionManager by lazy { VoiceSessionManager.getInstance(context) }

    @Synchronized
    override fun createSession(source: InvocationSource): VoiceSessionHandle {
        val current = activeSessionRef.get()
        if (current != null) {
            Log.i(TAG, "Pre-empting existing session ${current.sessionId} (${current.source}) for new $source invocation")
            endSession(current.sessionId, "Pre-empted by ${source.name}")
        }

        val newHandle = VoiceSessionHandle(
            sessionId = "session-${UUID.randomUUID().toString().substring(0, 8)}",
            source = source
        )
        activeSessionRef.set(newHandle)
        Log.i(TAG, "Created session ${newHandle.sessionId} via ${source.name}")
        return newHandle
    }

    @Synchronized
    override fun startListening(sessionId: String): Boolean {
        val current = activeSessionRef.get()
        if (current == null || current.sessionId != sessionId) {
            Log.w(TAG, "startListening rejected: sessionId $sessionId does not match active session ${current?.sessionId}")
            return false
        }
        return voiceSessionManager.startSession()
    }

    @Synchronized
    override fun stopListening(sessionId: String) {
        val current = activeSessionRef.get()
        if (current?.sessionId == sessionId) {
            voiceSessionManager.stopSession("Stop requested by coordinator for $sessionId")
        }
    }

    @Synchronized
    override fun interrupt(sessionId: String) {
        val current = activeSessionRef.get()
        if (current?.sessionId == sessionId) {
            voiceSessionManager.interrupt("Coordinator interrupt for $sessionId")
        }
    }

    @Synchronized
    override fun endSession(sessionId: String, reason: String) {
        val current = activeSessionRef.get()
        if (current?.sessionId == sessionId) {
            Log.i(TAG, "Ending active session $sessionId: $reason")
            voiceSessionManager.stopSession(reason)
            activeSessionRef.set(null)
        }
    }

    override fun getActiveSession(): VoiceSessionHandle? {
        return activeSessionRef.get()
    }
}
