package expo.modules.voiceservice

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.util.Log
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView

/**
 * Genuinely visible, short-lived foreground Activity used as a fallback when Android 14+
 * background/while-in-use restrictions prevent starting the microphone foreground service
 * directly from the overlay.
 *
 * Waits until resumed AND window-focused before re-checking microphone eligibility and
 * starting VoiceForegroundService, then closes cleanly.
 */
class VoiceCaptureTrampolineActivity : Activity() {
    companion object {
        private const val TAG = "VoiceCaptureTrampoline"
        const val EXTRA_SESSION_ID = "session_id"
    }

    private var captureAttempted = false
    private var isActivityResumed = false
    private var sessionId: String = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        sessionId = intent?.getStringExtra(EXTRA_SESSION_ID).orEmpty()

        val density = resources.displayMetrics.density
        val pad = (20 * density).toInt()
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(pad, pad, pad, pad)
            setBackgroundColor(Color.parseColor("#111827"))
        }

        val progress = ProgressBar(this).apply {
            isIndeterminate = true
        }
        val label = TextView(this).apply {
            text = "Starting Kyvanta voice capture…"
            setTextColor(Color.WHITE)
            textSize = 15f
            setPadding((14 * density).toInt(), 0, 0, 0)
        }
        container.addView(progress)
        container.addView(label)
        setContentView(container)
    }

    override fun onResume() {
        super.onResume()
        isActivityResumed = true
        maybeStartCapture()
    }

    override fun onPause() {
        isActivityResumed = false
        super.onPause()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            maybeStartCapture()
        }
    }

    private fun maybeStartCapture() {
        if (captureAttempted || !isActivityResumed || !hasWindowFocus()) {
            return
        }
        captureAttempted = true

        if (!OverlayPermissionManager.hasRecordAudioPermission(this)) {
            Log.w(TAG, "RECORD_AUDIO missing when trampoline became visible")
            ExpoVoiceServiceModule.dispatchVoiceCaptureBlocked(
                sessionId = sessionId,
                code = "RECORD_AUDIO_MISSING",
                reason = "Microphone permission is required before starting voice capture."
            )
            finish()
            return
        }

        val started = VoiceForegroundService.startForegroundCaptureDirect(this, sessionId)
        if (!started.success) {
            ExpoVoiceServiceModule.dispatchVoiceCaptureBlocked(
                sessionId = sessionId,
                code = started.errorCode ?: "MIC_FGS_START_FAILED",
                reason = started.reason ?: "Unable to start microphone foreground service."
            )
        } else {
            ExpoVoiceServiceModule.dispatchVoiceCaptureAuthorized(sessionId)
        }
        finish()
    }
}
