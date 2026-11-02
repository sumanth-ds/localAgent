package com.localagent

import android.app.Activity
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.view.WindowManager
import expo.modules.voiceservice.AssistantOverlayManager

/**
 * Lightweight translucent activity that handles OS-level ASSIST and VOICE_COMMAND actions
 * (e.g. holding the power button or corner swipe gesture).
 * Remains active in the foreground to maintain audio focus and keep the voice interaction responsive.
 */
class AssistantActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        
        // Ensure transparent translucent window styling
        window.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        window.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)

        AssistantOverlayManager.bindHostActivity(this)
        AssistantOverlayManager.show(this)
    }

    override fun onBackPressed() {
        AssistantOverlayManager.dismiss(this)
        finish()
    }

    override fun onDestroy() {
        AssistantOverlayManager.unbindHostActivity(this)
        super.onDestroy()
    }
}
