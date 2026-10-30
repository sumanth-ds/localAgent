package expo.modules.voiceservice

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.content.Intent
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import java.util.Locale

/** Creates a short-lived system assistant session, then hands interaction to the local app UI. */
class LocalAssistantSessionService : VoiceInteractionSessionService() {
    override fun onNewSession(args: Bundle?): VoiceInteractionSession = LocalAssistantSession(this)
}

private class LocalAssistantSession(context: android.content.Context) : VoiceInteractionSession(context) {
    private val handler = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var statusText: TextView? = null
    private var timeout: Runnable? = null

    override fun onCreateContentView(): View {
        val padding = (20 * context.resources.displayMetrics.density).toInt()
        val root = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(padding, padding, padding, padding)
            background = GradientDrawable().apply {
                setColor(Color.rgb(24, 25, 32))
                cornerRadius = 28 * context.resources.displayMetrics.density
            }
        }
        val orb = TextView(context).apply {
            text = "●"
            textSize = 32f
            setTextColor(Color.rgb(129, 140, 248))
            gravity = Gravity.CENTER
            contentDescription = "Assistant is listening"
        }
        statusText = TextView(context).apply {
            text = "Starting private voice input…"
            textSize = 16f
            setTextColor(Color.WHITE)
            setPadding(padding, 0, 0, 0)
            contentDescription = "Assistant listening status"
        }
        root.addView(orb, LinearLayout.LayoutParams(padding * 2, padding * 2))
        root.addView(statusText, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        return root
    }

    override fun onShow(args: Bundle?, showFlags: Int) {
        super.onShow(args, showFlags)
        handler.postDelayed({ startLocalRecognition() }, 250)
    }

    private fun startLocalRecognition() {
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.S ||
            !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
            showStatus("On-device speech recognition is unavailable on this device.")
            return
        }
        if (context.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            showStatus("Allow microphone access in the app, then invoke the assistant again.")
            return
        }

        try {
            val localRecognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
            recognizer = localRecognizer
            localRecognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    showStatus("Listening · on this device")
                    timeout = Runnable {
                        showStatus("Listening stopped. Invoke again to try once more.")
                        try { localRecognizer.stopListening() } catch (_: Exception) {}
                    }.also { handler.postDelayed(it, 7_000) }
                }
                override fun onBeginningOfSpeech() = showStatus("Listening · on this device")
                override fun onRmsChanged(rmsdB: Float) = Unit
                override fun onBufferReceived(buffer: ByteArray?) = Unit
                override fun onEndOfSpeech() = showStatus("Processing locally…")
                override fun onError(error: Int) {
                    clearTimeout()
                    showStatus(if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) "Microphone access is needed." else "No speech recognized. Invoke again to retry.")
                    releaseRecognizer()
                }
                override fun onResults(results: Bundle?) {
                    clearTimeout()
                    val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim().orEmpty()
                    releaseRecognizer()
                    if (text.isBlank()) {
                        showStatus("No speech recognized. Invoke again to retry.")
                        return
                    }
                    showStatus("Processing on this device…")
                    val assistantIntent = Intent(Intent.ACTION_MAIN).setClassName(context.packageName, "${context.packageName}.MainActivity").apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                        putExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_INVOCATION, true)
                        putExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_TRANSCRIPT, text)
                    }
                    startAssistantActivity(assistantIntent)
                    hide()
                }
                override fun onPartialResults(partialResults: Bundle?) {
                    val partial = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                    showStatus(if (partial.isNullOrBlank()) "Listening · on this device" else partial)
                }
                override fun onEvent(eventType: Int, params: Bundle?) = Unit
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1800L)
            }
            localRecognizer.startListening(intent)
        } catch (_: Exception) {
            releaseRecognizer()
            showStatus("Could not start private voice input. Open the app and check microphone access.")
        }
    }

    private fun showStatus(message: String) {
        handler.post { statusText?.text = message }
    }

    private fun clearTimeout() {
        timeout?.let(handler::removeCallbacks)
        timeout = null
    }

    private fun releaseRecognizer() {
        clearTimeout()
        try { recognizer?.cancel() } catch (_: Exception) {}
        try { recognizer?.destroy() } catch (_: Exception) {}
        recognizer = null
    }

    override fun onHide() {
        releaseRecognizer()
        super.onHide()
    }

    override fun onDestroy() {
        releaseRecognizer()
        super.onDestroy()
    }
}

