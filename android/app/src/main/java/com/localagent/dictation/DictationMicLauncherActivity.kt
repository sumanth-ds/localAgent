package com.localagent.dictation

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.util.Log
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

/**
 * DictationMicLauncherActivity — invisible, zero-animation foreground trampoline Activity.
 *
 * Why this exists (Android 14+ / targetSdk 36):
 *   When the user taps the floating mic overlay while another app (WhatsApp, Messages, Chrome)
 *   is in the foreground, Android 14+ blocks background apps from starting a
 *   `FOREGROUND_SERVICE_MICROPHONE` service or initializing `AudioRecord` directly.
 *
 *   Launching this translucent Activity briefly brings Kyvanta into a foreground-eligible state
 *   for a few milliseconds:
 *     1. Checks/requests `RECORD_AUDIO` if needed.
 *     2. Starts `DictationForegroundService` (with `FOREGROUND_SERVICE_TYPE_MICROPHONE`).
 *     3. Starts `DictationSessionManager.startDictation()`.
 *     4. Immediately calls `finish()` with zero transition animation, returning focus to the
 *        target app while the microphone foreground service continues recording.
 */
class DictationMicLauncherActivity : Activity() {

    companion object {
        private const val TAG = "DictationMicLauncher"
        private const val REQ_RECORD_AUDIO = 9401
        const val EXTRA_MODE = "mode"
        const val MODE_DICTATION = "dictation"
        const val MODE_ASSISTANT = "assistant"
    }

    private var handled = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            overrideActivityTransition(OVERRIDE_TRANSITION_OPEN, 0, 0)
            overrideActivityTransition(OVERRIDE_TRANSITION_CLOSE, 0, 0)
        } else {
            @Suppress("DEPRECATION")
            overridePendingTransition(0, 0)
        }
    }

    override fun onResume() {
        super.onResume()
        if (handled) return
        handled = true

        val hasMicPerm = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED

        if (!hasMicPerm) {
            Log.i(TAG, "Requesting RECORD_AUDIO permission")
            ActivityCompat.requestPermissions(
                this,
                arrayOf(Manifest.permission.RECORD_AUDIO),
                REQ_RECORD_AUDIO
            )
            return
        }

        startForegroundMicAndFinish()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_RECORD_AUDIO &&
            grantResults.isNotEmpty() &&
            grantResults[0] == PackageManager.PERMISSION_GRANTED
        ) {
            startForegroundMicAndFinish()
        } else {
            Log.w(TAG, "RECORD_AUDIO permission denied")
            FloatingOverlayService.getInstance(applicationContext).updateState(DictationState.ERROR)
            finishNoAnim()
        }
    }

    private fun startForegroundMicAndFinish() {
        try {
            val fgsIntent = Intent(applicationContext, DictationForegroundService::class.java).apply {
                action = DictationForegroundService.ACTION_START
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                applicationContext.startForegroundService(fgsIntent)
            } else {
                applicationContext.startService(fgsIntent)
            }

            val mode = intent?.getStringExtra(EXTRA_MODE) ?: MODE_DICTATION
            if (mode == MODE_ASSISTANT) {
                GlobalAssistantController.getInstance(applicationContext).startAssistantSession()
                Log.i(TAG, "Started headless Global Assistant session cleanly")
            } else {
                val overlay = FloatingOverlayService.getInstance(applicationContext)
                DictationSessionManager.getInstance(applicationContext) { event ->
                    overlay.updateState(event.state)
                }.startDictation()
                Log.i(TAG, "Started foreground mic + dictation session cleanly")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start dictation from launcher", e)
            FloatingOverlayService.getInstance(applicationContext).updateState(DictationState.ERROR)
        }
        // Brief delay so DictationForegroundService.onCreate() -> startForeground() and
        // AudioRecord.startRecording() complete while Activity is still TOP (prevents Android 14+ audio silencing).
        android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
            finishNoAnim()
        }, 180L)
    }

    private fun finishNoAnim() {
        finish()
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            @Suppress("DEPRECATION")
            overridePendingTransition(0, 0)
        }
    }
}
