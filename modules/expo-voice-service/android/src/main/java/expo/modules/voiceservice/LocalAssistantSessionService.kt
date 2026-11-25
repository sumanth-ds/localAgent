package expo.modules.voiceservice

import android.animation.ValueAnimator
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.drawable.GradientDrawable
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService
import android.view.Gravity
import android.view.View
import android.view.animation.LinearInterpolator
import android.widget.LinearLayout
import android.widget.TextView
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.sin

/** System assistant overlay session that handles voice commands in-place without leaving the current app. */
class LocalAssistantSessionService : VoiceInteractionSessionService() {
    override fun onNewSession(args: Bundle?): VoiceInteractionSession = LocalAssistantSession(this)
}

private class LocalAssistantSession(context: Context) : VoiceInteractionSession(context) {
    private val tag = "LocalAgentSession"
    private val handler = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var orbView: AssistantOrbView? = null
    private var statusText: TextView? = null
    private var timeout: Runnable? = null
    private var tts: TextToSpeech? = null
    private var isTtsReady = false

    override fun onCreate() {
        super.onCreate()
        try {
            tts = TextToSpeech(context) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    tts?.language = Locale.getDefault()
                    isTtsReady = true
                }
            }
        } catch (_: Exception) {}
    }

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
            setOnClickListener { hide() }
        }
        val orb = AssistantOrbView(context).apply {
            contentDescription = "Assistant listening animation"
        }
        orbView = orb
        val title = TextView(context).apply {
            text = "K Voice"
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
        android.util.Log.i(tag, "Assistant session shown -> launching AssistantActivity")
        try {
            val intent = Intent(context, Class.forName("com.localagent.AssistantActivity")).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            }
            startAssistantActivity(intent)
            handler.postDelayed({ hide() }, 400)
        } catch (e: Exception) {
            android.util.Log.e(tag, "Cannot launch AssistantActivity from session", e)
            showStatus("Listening · on this device")
            handler.postDelayed({ startLocalRecognition() }, 250)
        }
    }

    private fun startLocalRecognition(
        languageTag: String = context.getSharedPreferences(
            VoiceForegroundService.PREFS_NAME,
            Context.MODE_PRIVATE,
        ).getString(VoiceForegroundService.PREF_SPEECH_LANGUAGE, null)
            ?.takeIf { it.isNotBlank() } ?: Locale.getDefault().toLanguageTag(),
        languageFallbackAttempt: Boolean = false,
    ) {
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.S ||
            !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
            showStatus("On-device speech recognition is unavailable on this device.")
            return
        }
        if (context.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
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
                    android.util.Log.i(tag, "On-device speech recognition completed: $text")
                    releaseRecognizer()
                    if (text.isBlank()) {
                        showStatus("No speech · Hey Agent is ready again")
                        rearmWakePhrase()
                        handler.postDelayed({ hide() }, 700)
                        return
                    }
                    handleInPlaceCommand(text)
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
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2200L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1800L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 3000L)
            }
            localRecognizer.startListening(intent)
        } catch (error: Exception) {
            android.util.Log.e(tag, "Could not start on-device speech recognition", error)
            releaseRecognizer()
            showStatus("Could not start private voice input. Open the app and check microphone access.")
        }
    }

    /** Execute voice requests in place as an overlay without forcing MainActivity to open. */
    private fun handleInPlaceCommand(rawText: String) {
        val clean = rawText.trim().lowercase()
        val text = clean.replace(Regex("^(?:hey agent|ok agent|hello agent|agent)[, ]*"), "")

        // Explicit request to open the full app
        if (text.contains("open app") || text.contains("open k voice") || text.contains("open assistant") ||
            text.contains("full screen") || text.contains("open chat") || text.contains("open home")) {
            showStatus("Opening assistant…")
            val assistantIntent = Intent(Intent.ACTION_MAIN).setClassName(context.packageName, "${context.packageName}.MainActivity").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                putExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_INVOCATION, true)
                putExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_TRANSCRIPT, rawText)
            }
            handler.postDelayed({
                startAssistantActivity(assistantIntent)
                hide()
            }, 300)
            return
        }

        // 1. Flashlight / Torch
        if (text.contains("flashlight") || text.contains("torch")) {
            val enable = !text.contains("off") && !text.contains("stop") && !text.contains("disable")
            try {
                val camManager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
                val cameraId = camManager.cameraIdList.firstOrNull()
                if (cameraId != null) {
                    camManager.setTorchMode(cameraId, enable)
                    val msg = if (enable) "Flashlight turned on" else "Flashlight turned off"
                    speakAndDismiss(msg)
                    return
                }
            } catch (_: Exception) {}
        }

        // 2. Battery Status
        if (text.contains("battery")) {
            try {
                val bm = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
                val level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
                val isCharging = bm.isCharging
                val msg = "Battery is at $level percent" + if (isCharging) ", charging" else ""
                speakAndDismiss(msg)
                return
            } catch (_: Exception) {}
        }

        // 3. Volume Control
        if (text.contains("volume") || text.contains("mute")) {
            try {
                val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                val maxVol = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
                val curVol = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
                val isMute = text.contains("mute") && !text.contains("unmute")
                val isUp = text.contains("up") || text.contains("increase") || text.contains("raise")
                val isDown = text.contains("down") || text.contains("decrease") || text.contains("lower")
                val newVol = when {
                    isMute -> 0
                    isUp -> (curVol + 2).coerceAtMost(maxVol)
                    isDown -> (curVol - 2).coerceAtLeast(0)
                    else -> curVol
                }
                audio.setStreamVolume(AudioManager.STREAM_MUSIC, newVol, 0)
                val msg = when {
                    isMute -> "Volume muted"
                    isUp -> "Volume increased"
                    isDown -> "Volume decreased"
                    else -> "Volume is at ${newVol * 100 / maxVol} percent"
                }
                speakAndDismiss(msg)
                return
            } catch (_: Exception) {}
        }

        // 4. Current Time and Date
        if (text.contains("time") && (text.contains("what") || text.contains("current") || text.contains("tell") || text == "time")) {
            val timeStr = SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date())
            speakAndDismiss("It's $timeStr")
            return
        }
        if (text.contains("date") || text.contains("day") || text.contains("today")) {
            val dateStr = SimpleDateFormat("EEEE, MMMM d", Locale.getDefault()).format(Date())
            speakAndDismiss("Today is $dateStr")
            return
        }

        // 5. Open Third-Party Apps or System Settings
        if (text.startsWith("open ") || text.startsWith("launch ")) {
            val appQuery = text.replace(Regex("^(?:open|launch) "), "").trim()
            val handled = launchAppOrSetting(appQuery)
            if (handled) {
                speakAndDismiss("Opening $appQuery", 1200L)
                return
            }
        }

        // 6. Simple Arithmetic / Math
        val mathResult = tryEvaluateMath(text)
        if (mathResult != null) {
            speakAndDismiss("The answer is $mathResult")
            return
        }

        // 7. General Assistant & Skills Query -> Forward to Local Cognitive Engine
        showStatus("Processing with local AI…")
        val assistantIntent = Intent(Intent.ACTION_MAIN).setClassName(context.packageName, "${context.packageName}.MainActivity").apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_INVOCATION, true)
            putExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_TRANSCRIPT, rawText)
        }
        handler.postDelayed({
            try {
                startAssistantActivity(assistantIntent)
            } catch (_: Exception) {
                context.startActivity(assistantIntent)
            }
            hide()
        }, 250)
    }

    private fun launchAppOrSetting(query: String): Boolean {
        val q = query.lowercase()
        when {
            q.contains("youtube") -> return launchPackageOrUri("com.google.android.youtube", "https://www.youtube.com")
            q.contains("whatsapp") -> return launchPackageOrUri("com.whatsapp", null)
            q.contains("chrome") || q.contains("browser") -> return launchPackageOrUri("com.android.chrome", "https://www.google.com")
            q.contains("camera") -> {
                return try {
                    context.startActivity(Intent(MediaStore.ACTION_IMAGE_CAPTURE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    true
                } catch (_: Exception) { false }
            }
            q.contains("setting") -> {
                return try {
                    val action = when {
                        q.contains("wifi") -> Settings.ACTION_WIFI_SETTINGS
                        q.contains("bluetooth") -> Settings.ACTION_BLUETOOTH_SETTINGS
                        else -> Settings.ACTION_SETTINGS
                    }
                    context.startActivity(Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    true
                } catch (_: Exception) { false }
            }
        }

        // Search installed apps by name
        return try {
            val pm = context.packageManager
            val packages = pm.getInstalledApplications(PackageManager.GET_META_DATA)
            for (app in packages) {
                val label = pm.getApplicationLabel(app).toString().lowercase()
                if (label == q || label.contains(q)) {
                    val launchIntent = pm.getLaunchIntentForPackage(app.packageName)
                    if (launchIntent != null) {
                        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        context.startActivity(launchIntent)
                        return true
                    }
                }
            }
            false
        } catch (_: Exception) { false }
    }

    private fun launchPackageOrUri(pkgName: String, fallbackUri: String?): Boolean {
        return try {
            val pm = context.packageManager
            val intent = pm.getLaunchIntentForPackage(pkgName)
            if (intent != null) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
                true
            } else if (fallbackUri != null) {
                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUri)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                true
            } else false
        } catch (_: Exception) { false }
    }

    private fun tryEvaluateMath(expr: String): String? {
        val clean = expr.replace("plus", "+").replace("minus", "-").replace("times", "*")
            .replace("multiplied by", "*").replace("divided by", "/").replace("x", "*")
        val match = Regex("""(\d+(?:\.\d+)?)\s*([\+\-\*\/])\s*(\d+(?:\.\d+)?)""").find(clean) ?: return null
        val (num1Str, op, num2Str) = match.destructured
        val n1 = num1Str.toDoubleOrNull() ?: return null
        val n2 = num2Str.toDoubleOrNull() ?: return null
        val res = when (op) {
            "+" -> n1 + n2
            "-" -> n1 - n2
            "*" -> n1 * n2
            "/" -> if (n2 != 0.0) n1 / n2 else return "cannot divide by zero"
            else -> return null
        }
        return if (res == res.toLong().toDouble()) res.toLong().toString() else String.format(Locale.US, "%.2f", res)
    }

    private fun speakAndDismiss(replyText: String, delayDismissMs: Long = 2500L) {
        // Half-duplex: cancel & release local recognizer before TTS speaks
        try {
            recognizer?.cancel()
            recognizer?.destroy()
        } catch (_: Exception) {}
        recognizer = null
        showStatus(replyText)
        val utteranceId = "inplace_${System.currentTimeMillis()}"
        try {
            if (isTtsReady && tts != null) {
                tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) = Unit
                    override fun onDone(utteranceId: String?) {
                        rearmWakePhrase()
                        handler.postDelayed({ hide() }, 500)
                    }
                    @Deprecated("Deprecated in Java")
                    override fun onError(utteranceId: String?) {
                        rearmWakePhrase()
                        handler.postDelayed({ hide() }, 1000)
                    }
                })
                tts?.speak(replyText, TextToSpeech.QUEUE_FLUSH, null, utteranceId)
            } else {
                rearmWakePhrase()
                handler.postDelayed({ hide() }, maxOf(delayDismissMs, replyText.length * 60L))
            }
        } catch (_: Exception) {
            rearmWakePhrase()
            handler.postDelayed({ hide() }, delayDismissMs)
        }
    }

    private fun showStatus(message: String) {
        handler.post {
            statusText?.text = message
            orbView?.setStage(when {
                message.startsWith("Listening") -> AssistantOrbView.STAGE_LISTENING
                message.startsWith("Processing") || message.startsWith("Opening") -> AssistantOrbView.STAGE_PROCESSING
                message.startsWith("Ready") -> AssistantOrbView.STAGE_IDLE
                else -> AssistantOrbView.STAGE_IDLE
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

    /** Return to the explicitly armed hotword mode after an assistant turn. */
    private fun rearmWakePhrase() {
        val stillEnabled = context.getSharedPreferences(VoiceForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(VoiceForegroundService.PREF_WAKE_ENABLED, false)
        if (!stillEnabled) return
        try {
            androidx.core.content.ContextCompat.startForegroundService(
                context,
                Intent(context, VoiceForegroundService::class.java).setAction(VoiceForegroundService.ACTION_START_WAKE),
            )
        } catch (_: Exception) {}
    }

    override fun onHide() {
        android.util.Log.i(tag, "Assistant session hidden")
        try {
            tts?.stop()
        } catch (_: Exception) {}
        releaseRecognizer()
        orbView?.setStage(AssistantOrbView.STAGE_IDLE)
        rearmWakePhrase()
        super.onHide()
    }

    override fun onDestroy() {
        releaseRecognizer()
        try {
            tts?.stop()
            tts?.shutdown()
        } catch (_: Exception) {}
        tts = null
        isTtsReady = false
        super.onDestroy()
    }
}

/** Small animated system-session orb with a voice-reactive waveform. */
private class AssistantOrbView(context: Context) : View(context) {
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
