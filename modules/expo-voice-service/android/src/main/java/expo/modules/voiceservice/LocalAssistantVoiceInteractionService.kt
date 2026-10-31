package expo.modules.voiceservice

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Bundle
import android.service.voice.VoiceInteractionService
import android.service.voice.VoiceInteractionSession
import androidx.core.content.ContextCompat

/** OS-managed assistant entry point. Android keeps the selected service available for system invocation. */
class LocalAssistantVoiceInteractionService : VoiceInteractionService() {
    companion object {
        const val EXTRA_ASSISTANT_INVOCATION = "com.localagent.extra.ASSISTANT_INVOCATION"
        const val EXTRA_ASSISTANT_TRANSCRIPT = "com.localagent.extra.ASSISTANT_TRANSCRIPT"
        const val ACTION_SHOW_WAKE_SESSION = "com.localagent.action.SHOW_WAKE_ASSISTANT_SESSION"
    }

    private var wakeReceiver: BroadcastReceiver? = null

    override fun onCreate() {
        super.onCreate()
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) {
                if (intent?.action == ACTION_SHOW_WAKE_SESSION && isActiveService(
                        this@LocalAssistantVoiceInteractionService,
                        ComponentName(this@LocalAssistantVoiceInteractionService, LocalAssistantVoiceInteractionService::class.java),
                    )) {
                    showSession(Bundle().apply { putBoolean(EXTRA_ASSISTANT_INVOCATION, true) }, VoiceInteractionSession.SHOW_WITH_ASSIST)
                }
            }
        }
        wakeReceiver = receiver
        ContextCompat.registerReceiver(
            this,
            receiver,
            IntentFilter(ACTION_SHOW_WAKE_SESSION),
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
        val wakeEnabled = getSharedPreferences(VoiceForegroundService.PREFS_NAME, MODE_PRIVATE)
            .getBoolean(VoiceForegroundService.PREF_WAKE_ENABLED, false)
        if (wakeEnabled) {
            try {
                ContextCompat.startForegroundService(
                    this,
                    Intent(this, VoiceForegroundService::class.java).setAction(VoiceForegroundService.ACTION_START_WAKE),
                )
            } catch (_: Exception) {
                // Android/OEM policy may deny microphone start while locked; the UI reports the active state.
            }
        }
    }

    override fun onDestroy() {
        try { wakeReceiver?.let { unregisterReceiver(it) } } catch (_: Exception) {}
        wakeReceiver = null
        super.onDestroy()
    }
}

