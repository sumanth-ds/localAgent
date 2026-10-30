package expo.modules.voiceservice

import android.service.voice.VoiceInteractionService

/** OS-managed assistant entry point. Android keeps the selected service available for system invocation. */
class LocalAssistantVoiceInteractionService : VoiceInteractionService() {
    companion object {
        const val EXTRA_ASSISTANT_INVOCATION = "com.localagent.extra.ASSISTANT_INVOCATION"
        const val EXTRA_ASSISTANT_TRANSCRIPT = "com.localagent.extra.ASSISTANT_TRANSCRIPT"
    }
}

