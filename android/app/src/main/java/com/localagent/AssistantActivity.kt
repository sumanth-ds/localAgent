package com.localagent

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import expo.modules.voiceservice.AssistantOverlayManager

/**
 * Lightweight translucent activity that handles OS-level ASSIST and VOICE_COMMAND actions
 * (e.g. holding the power button or corner swipe gesture).
 * Instantly displays the floating Siri-style overlay over whatever app the user is on.
 */
class AssistantActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        try {
            AssistantOverlayManager.show(applicationContext)
        } catch (_: Exception) {}
        finish()
    }
}
