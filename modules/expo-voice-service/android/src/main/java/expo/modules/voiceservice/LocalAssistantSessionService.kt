package expo.modules.voiceservice

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.animation.ValueAnimator
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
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
import android.view.animation.LinearInterpolator
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.sin
import java.util.Locale

/** Creates a short-lived system assistant session, then hands interaction to the local app UI. */
class LocalAssistantSessionService : VoiceInteractionSessionService() {
    override fun onNewSession(args: Bundle?): VoiceInteractionSession = LocalAssistantSession(this)
}

private class LocalAssistantSession(context: android.content.Context) : VoiceInteractionSession(context) {
    private val tag = "LocalAgentSession"
    private val handler = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var orbView: AssistantOrbView? = null
    private var statusText: TextView? = null
    private var timeout: Runnable? = null

    override fun onCreateContentView(): View {
        val padding = (20 * context.resources.displayMetrics.density).toInt()
        val root = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(padding, padding, padding, padding)
            minimumWidth = (320 * context.resources.displayMetrics.density).toInt()
            background = GradientDrawable().apply {
                setColor(Color.rgb(18, 20, 30))
                cornerRadius = 32 * context.resources.displayMetrics.density
            }
        }
        val orb = AssistantOrbView(context).apply {
            contentDescription = "Assistant listening animation"
        }
        orbView = orb
        val title = TextView(context).apply {
            text = "Local assistant"
            textSize = 18f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            setPadding(0, padding / 2, 0, 0)
        }
        statusText = TextView(context).apply {
            text = "Ready for your command"
            textSize = 14f
            setTextColor(Color.rgb(203, 207, 220))
            gravity = Gravity.CENTER
            setPadding(padding / 2, padding / 3, padding / 2, padding / 2)
            contentDescription = "Assistant listening status"
        }
        root.addView(orb, LinearLayout.LayoutParams(padding * 5, padding * 5))
        root.addView(title, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        root.addView(statusText, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        return root
    }

    override fun onShow(args: Bundle?, showFlags: Int) {
        super.onShow(args, showFlags)
        android.util.Log.i(tag, "Assistant session shown")
        showStatus("Listening · on this device")
        handler.postDelayed({ startLocalRecognition() }, 250)
    }

    private fun startLocalRecognition(
        languageTag: String = context.getSharedPreferences(
            VoiceForegroundService.PREFS_NAME,
            android.content.Context.MODE_PRIVATE,
        ).getString(VoiceForegroundService.PREF_SPEECH_LANGUAGE, null)
            ?.takeIf { it.isNotBlank() } ?: Locale.getDefault().toLanguageTag(),
        languageFallbackAttempt: Boolean = false,
    ) {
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
                    android.util.Log.i(tag, "On-device speech recognition ready")
                    showStatus("Listening · on this device")
                    timeout = Runnable {
                        showStatus("No speech · Hey Agent is ready again")
                        releaseRecognizer()
                        rearmWakePhrase()
                        handler.postDelayed({ hide() }, 700)
                    }.also { handler.postDelayed(it, 7_000) }
                }
                override fun onBeginningOfSpeech() = showStatus("Listening · on this device")
                override fun onRmsChanged(rmsdB: Float) { orbView?.setAudioLevel(rmsdB) }
                override fun onBufferReceived(buffer: ByteArray?) = Unit
                override fun onEndOfSpeech() = showStatus("Processing locally…")
                override fun onError(error: Int) {
                    android.util.Log.w(tag, "On-device speech recognition ended with code=$error")
                    clearTimeout()
                    releaseRecognizer()
                    val baseLanguage = Locale.forLanguageTag(languageTag).language
                    if ((error == 12 || error == 13) && !languageFallbackAttempt &&
                        baseLanguage.isNotBlank() && !baseLanguage.equals(languageTag, ignoreCase = true)) {
                        handler.postDelayed({ startLocalRecognition(baseLanguage, true) }, 250)
                        return
                    }
                    if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                        showStatus("Microphone access is needed.")
                    } else if (error == 12 || error == 13) {
                        val displayLanguage = Locale.forLanguageTag(languageTag).displayLanguage.ifBlank { languageTag }
                        showStatus("Install an offline speech model for $displayLanguage in Android speech settings.")
                        rearmWakePhrase()
                        handler.postDelayed({ hide() }, 1400)
                    } else {
                        showStatus("No speech · Hey Agent is ready again")
                        rearmWakePhrase()
                        handler.postDelayed({ hide() }, 700)
                    }
                }
                override fun onResults(results: Bundle?) {
                    clearTimeout()
                    val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim().orEmpty()
                    android.util.Log.i(tag, "On-device speech recognition completed; hasResult=${text.isNotBlank()}")
                    releaseRecognizer()
                    if (text.isBlank()) {
                        showStatus("No speech · Hey Agent is ready again")
                        rearmWakePhrase()
                        handler.postDelayed({ hide() }, 700)
                        return
                    }
                    showStatus("Opening assistant…")
                    val assistantIntent = Intent(Intent.ACTION_MAIN).setClassName(context.packageName, "${context.packageName}.MainActivity").apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                        putExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_INVOCATION, true)
                        putExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_TRANSCRIPT, text)
                    }
                    handler.postDelayed({
                        startAssistantActivity(assistantIntent)
                        hide()
                    }, 450)
                }
                override fun onPartialResults(partialResults: Bundle?) {
                    val partial = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                    showStatus(if (partial.isNullOrBlank()) "Listening · on this device" else partial)
                }
                override fun onEvent(eventType: Int, params: Bundle?) = Unit
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, languageTag)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1800L)
            }
            localRecognizer.startListening(intent)
        } catch (error: Exception) {
            android.util.Log.e(tag, "Could not start on-device speech recognition", error)
            releaseRecognizer()
            showStatus("Could not start private voice input. Open the app and check microphone access.")
        }
    }

    private fun showStatus(message: String) {
        handler.post {
            statusText?.text = message
            orbView?.setStage(when {
                message.startsWith("Listening") -> AssistantOrbView.STAGE_LISTENING
                message.startsWith("Processing") || message.startsWith("Opening") -> AssistantOrbView.STAGE_PROCESSING
                message.startsWith("Ready") -> AssistantOrbView.STAGE_IDLE
                else -> AssistantOrbView.STAGE_ERROR
            })
        }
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

    /** Return to the explicitly armed hotword mode after an empty assistant turn. */
    private fun rearmWakePhrase() {
        val stillEnabled = context.getSharedPreferences(VoiceForegroundService.PREFS_NAME, android.content.Context.MODE_PRIVATE)
            .getBoolean(VoiceForegroundService.PREF_WAKE_ENABLED, false)
        if (!stillEnabled) return
        try {
            androidx.core.content.ContextCompat.startForegroundService(
                context,
                Intent(context, VoiceForegroundService::class.java).setAction(VoiceForegroundService.ACTION_START_WAKE),
            )
        } catch (_: Exception) {
            // Android or the device manufacturer may block microphone foreground service startup.
        }
    }

    override fun onHide() {
        android.util.Log.i(tag, "Assistant session hidden")
        releaseRecognizer()
        orbView?.setStage(AssistantOrbView.STAGE_IDLE)
        super.onHide()
    }

    override fun onDestroy() {
        releaseRecognizer()
        super.onDestroy()
    }
}

/** Small animated system-session orb with a voice-reactive waveform. */
private class AssistantOrbView(context: android.content.Context) : View(context) {
    companion object {
        const val STAGE_IDLE = 0
        const val STAGE_LISTENING = 1
        const val STAGE_PROCESSING = 2
        const val STAGE_ERROR = 3
    }

    private val density = context.resources.displayMetrics.density
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private var stage = STAGE_IDLE
    private var phase = 0f
    private var audioLevel = 0.25f
    private val animator = ValueAnimator.ofFloat(0f, 1f).apply {
        duration = 1100
        repeatCount = ValueAnimator.INFINITE
        repeatMode = ValueAnimator.REVERSE
        interpolator = LinearInterpolator()
        addUpdateListener {
            phase = it.animatedValue as Float
            invalidate()
        }
    }

    fun setStage(next: Int) {
        stage = next
        if (stage == STAGE_IDLE || stage == STAGE_ERROR) animator.cancel()
        else if (!animator.isStarted) animator.start()
        invalidate()
    }

    fun setAudioLevel(rmsDb: Float) {
        audioLevel = ((rmsDb + 5f) / 18f).coerceIn(0.12f, 1f)
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val cx = width / 2f
        val cy = height / 2f
        val radius = min(width, height) * 0.22f
        val pulse = if (stage == STAGE_IDLE || stage == STAGE_ERROR) 0f else phase
        val color = when (stage) {
            STAGE_PROCESSING -> Color.rgb(168, 120, 255)
            STAGE_ERROR -> Color.rgb(138, 145, 160)
            else -> Color.rgb(104, 126, 255)
        }

        paint.style = Paint.Style.FILL
        paint.color = Color.argb(25 + (pulse * 24).toInt(), Color.red(color), Color.green(color), Color.blue(color))
        canvas.drawCircle(cx, cy, radius * (2.0f + pulse * 0.22f), paint)
        paint.color = Color.argb(42 + (pulse * 35).toInt(), Color.red(color), Color.green(color), Color.blue(color))
        canvas.drawCircle(cx, cy, radius * (1.55f + pulse * 0.12f), paint)
        paint.color = color
        canvas.drawCircle(cx, cy, radius * (1.05f + pulse * 0.05f), paint)

        val barWidth = 4f * density
        val gap = 4f * density
        val totalWidth = 7 * barWidth + 6 * gap
        val startX = cx - totalWidth / 2f
        for (index in 0 until 7) {
            val wave = abs(sin(phase * Math.PI * 2.0 + index * 0.78)).toFloat()
            val activity = if (stage == STAGE_LISTENING) audioLevel else 0.35f + pulse * 0.4f
            val barHeight = (5f + wave * activity * 18f) * density
            val left = startX + index * (barWidth + gap)
            paint.color = Color.argb(225, 255, 255, 255)
            canvas.drawRoundRect(left, cy - barHeight / 2f, left + barWidth, cy + barHeight / 2f, barWidth, barWidth, paint)
        }
    }
}
