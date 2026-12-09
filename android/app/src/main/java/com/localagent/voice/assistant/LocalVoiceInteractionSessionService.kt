package com.localagent.voice.assistant

import android.os.Bundle
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService
import android.util.Log

/**
 * Android service that creates the VoiceInteractionSession when a system assistant invocation occurs.
 */
class LocalVoiceInteractionSessionService : VoiceInteractionSessionService() {

    companion object {
        private const val TAG = "LocalVoiceSessionSvc"
    }

    override fun onNewSession(args: Bundle?): VoiceInteractionSession {
        Log.i(TAG, "Creating new LocalVoiceInteractionSession")
        return LocalVoiceInteractionSession(this)
    }
}
