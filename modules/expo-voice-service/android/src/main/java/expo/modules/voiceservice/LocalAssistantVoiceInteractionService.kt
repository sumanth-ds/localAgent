package expo.modules.voiceservice

import android.content.ComponentName
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.service.voice.VoiceInteractionService
import android.service.voice.VoiceInteractionSession

/** OS-managed assistant entry point. Android keeps the selected service available for system invocation. */
class LocalAssistantVoiceInteractionService : VoiceInteractionService() {
    companion object {
        private const val TAG = "LocalAssistantVoice"
        const val EXTRA_ASSISTANT_INVOCATION = "com.localagent.extra.ASSISTANT_INVOCATION"
        const val EXTRA_ASSISTANT_TRANSCRIPT = "com.localagent.extra.ASSISTANT_TRANSCRIPT"
        @Volatile private var activeService: LocalAssistantVoiceInteractionService? = null

        fun requestWakeSession(onFailure: () -> Unit): Boolean {
            val service = activeService ?: return false
            service.mainHandler.post {
                if (!isActiveService(
                        service,
                        ComponentName(service, LocalAssistantVoiceInteractionService::class.java),
                    )) {
                    onFailure()
                    return@post
                }
                try {
                    service.showSession(
                        Bundle().apply { putBoolean(EXTRA_ASSISTANT_INVOCATION, true) },
                        VoiceInteractionSession.SHOW_WITH_ASSIST,
                    )
                    android.util.Log.i(TAG, "Assistant session requested")
                } catch (error: Exception) {
                    android.util.Log.e(TAG, "Could not show assistant session", error)
                    onFailure()
                }
            }
            return true
        }
    }

    private val mainHandler = Handler(Looper.getMainLooper())

    override fun onCreate() {
        super.onCreate()
        activeService = this
        val wakeEnabled = getSharedPreferences(VoiceForegroundService.PREFS_NAME, MODE_PRIVATE)
            .getBoolean(VoiceForegroundService.PREF_WAKE_ENABLED, false)
        android.util.Log.i(TAG, "Voice interaction service created; wakeEnabled=$wakeEnabled")
        if (wakeEnabled) {
            try {
                startForegroundService(
                    Intent(this, VoiceForegroundService::class.java)
                        .setAction(VoiceForegroundService.ACTION_START_WAKE),
                )
            } catch (error: Exception) {
                android.util.Log.e(TAG, "Could not start global wake detection", error)
            }
        }
    }
    override fun onDestroy() {
        if (activeService === this) activeService = null
        super.onDestroy()
    }
}
