package com.localagent.voice.assistant

import android.service.voice.VoiceInteractionService
import android.util.Log

/**
 * System-managed entry point for Android's Assistant framework.
 *
 * Runs as the selected assistant service. Kept lightweight: does not initialize
 * heavyweight AI models or audio capture until a session is explicitly started.
 */
class LocalVoiceInteractionService : VoiceInteractionService() {

    companion object {
        private const val TAG = "LocalVoiceInteraction"
    }

    override fun onReady() {
        super.onReady()
        Log.i(TAG, "LocalVoiceInteractionService ready. System assistant integration active.")
    }

    override fun onShutdown() {
        Log.i(TAG, "LocalVoiceInteractionService shutting down.")
        super.onShutdown()
    }
}
