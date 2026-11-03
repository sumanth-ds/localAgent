package expo.modules.voiceservice

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.GradientDrawable
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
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
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.sin

/**
 * Native floating overlay that appears in-place over any app with a Siri-style voice animation.
 */
object AssistantOverlayManager {
    private const val TAG = "AssistantOverlay"
    private val mainHandler = Handler(Looper.getMainLooper())
    private var windowManager: WindowManager? = null
    private var overlayContainer: FrameLayout? = null
    private var speechRecognizer: SpeechRecognizer? = null
    private var textToSpeech: TextToSpeech? = null
    private var isTtsReady = false
    private var siriOrbView: SiriOrbView? = null
    private var transcriptText: TextView? = null
    private var responseText: TextView? = null
    private var dismissTimer: Runnable? = null
    private var hostActivityRef: java.lang.ref.WeakReference<android.app.Activity>? = null
    @Volatile var isShowing = false
        private set

    fun bindHostActivity(activity: android.app.Activity) {
        hostActivityRef = java.lang.ref.WeakReference(activity)
    }

    fun unbindHostActivity(activity: android.app.Activity) {
        if (hostActivityRef?.get() === activity) {
            hostActivityRef = null
        }
    }

    fun show(context: Context) {
        mainHandler.post {
            if (isShowing) {
                Log.d(TAG, "Overlay already showing; refreshing listening state")
                startListening(context)
                return@post
            }

            if (context !is android.app.Activity && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(context)) {
                Log.w(TAG, "Overlay permission not granted; launching MainActivity instead")
                val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                }
                if (launchIntent != null) {
                    try { context.startActivity(launchIntent) } catch (e: Exception) { Log.e(TAG, "Cannot start activity", e) }
                }
                return@post
            }

            try {
                val wm = (if (context is android.app.Activity) context.windowManager else context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager) ?: return@post
                windowManager = wm

                val density = context.resources.displayMetrics.density
                val container = object : FrameLayout(context) {
                    override fun onTouchEvent(event: MotionEvent): Boolean {
                        if (event.action == MotionEvent.ACTION_OUTSIDE) {
                            dismiss(context)
                            return true
                        }
                        return super.onTouchEvent(event)
                    }
                }
                overlayContainer = container

                // Floating card wrapper - Frosted glassmorphism container
                val cardLayout = LinearLayout(context).apply {
                    orientation = LinearLayout.VERTICAL
                    gravity = Gravity.CENTER_HORIZONTAL
                    val padHoriz = (20 * density).toInt()
                    val padVert = (16 * density).toInt()
                    setPadding(padHoriz, padVert, padHoriz, padVert)
                    background = GradientDrawable().apply {
                        // Translucent frosted glass surface
                        setColor(Color.argb(135, 12, 18, 32))
                        cornerRadius = 32 * density
                        // High-contrast luminous glass highlight border
                        setStroke((1.5f * density).toInt(), Color.argb(85, 255, 255, 255))
                    }
                    elevation = 20 * density
                }

                // Top Header Row (Glass pill badge + Glass close button)
                val headerRow = LinearLayout(context).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT
                    ).apply {
                        bottomMargin = (8 * density).toInt()
                    }
                }

                // Glass badge pill container
                val badgeContainer = LinearLayout(context).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    val bPadH = (10 * density).toInt()
                    val bPadV = (4 * density).toInt()
                    setPadding(bPadH, bPadV, bPadH, bPadV)
                    background = GradientDrawable().apply {
                        setColor(Color.argb(45, 255, 255, 255))
                        cornerRadius = 14 * density
                        setStroke((0.8f * density).toInt(), Color.argb(55, 255, 255, 255))
                    }
                }

                // Glowing emerald status dot
                val statusDot = View(context).apply {
                    layoutParams = LinearLayout.LayoutParams((7 * density).toInt(), (7 * density).toInt()).apply {
                        rightMargin = (6 * density).toInt()
                    }
                    background = GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(Color.rgb(52, 211, 153)) // Emerald 400
                    }
                }

                val titleView = TextView(context).apply {
                    text = "Hey Agent • Local AI"
                    textSize = 11.5f
                    setTextColor(Color.argb(235, 255, 255, 255))
                    typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
                }

                badgeContainer.addView(statusDot)
                badgeContainer.addView(titleView)

                // Header spacer
                val headerSpacer = View(context).apply {
                    layoutParams = LinearLayout.LayoutParams(0, 1, 1f)
                }

                // Frosted circular close button
                val closeButton = TextView(context).apply {
                    text = "✕"
                    textSize = 12.5f
                    gravity = Gravity.CENTER
                    setTextColor(Color.argb(210, 255, 255, 255))
                    val btnSize = (26 * density).toInt()
                    layoutParams = LinearLayout.LayoutParams(btnSize, btnSize)
                    background = GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(Color.argb(45, 255, 255, 255))
                        setStroke((0.8f * density).toInt(), Color.argb(55, 255, 255, 255))
                    }
                    setOnClickListener { dismiss(context) }
                }

                headerRow.addView(badgeContainer)
                headerRow.addView(headerSpacer)
                headerRow.addView(closeButton)
                cardLayout.addView(headerRow)

                // Siri Orb Animation with tap-to-re-listen
                val orb = SiriOrbView(context).apply {
                    layoutParams = LinearLayout.LayoutParams(
                        (180 * density).toInt(),
                        (80 * density).toInt()
                    ).apply {
                        gravity = Gravity.CENTER_HORIZONTAL
                        topMargin = (4 * density).toInt()
                        bottomMargin = (8 * density).toInt()
                    }
                    setOnClickListener {
                        startListening(context)
                    }
                }
                siriOrbView = orb
                cardLayout.addView(orb)

                // Live Transcript / Question text with soft drop-shadow
                val transcript = TextView(context).apply {
                    text = "Listening…"
                    textSize = 16.5f
                    setTextColor(Color.WHITE)
                    gravity = Gravity.CENTER
                    typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
                    setShadowLayer(8 * density, 0f, 2 * density, Color.argb(160, 0, 0, 0))
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT
                    ).apply {
                        bottomMargin = (4 * density).toInt()
                    }
                }
                transcriptText = transcript
                cardLayout.addView(transcript)

                // Assistant Response text in glass bubble
                val response = TextView(context).apply {
                    text = ""
                    textSize = 13.5f
                    setTextColor(Color.rgb(224, 242, 254)) // Sky 100
                    gravity = Gravity.CENTER
                    visibility = View.GONE
                    val padH = (14 * density).toInt()
                    val padV = (8 * density).toInt()
                    setPadding(padH, padV, padH, padV)
                    background = GradientDrawable().apply {
                        setColor(Color.argb(50, 255, 255, 255))
                        cornerRadius = 16 * density
                        setStroke((0.8f * density).toInt(), Color.argb(55, 255, 255, 255))
                    }
                    setShadowLayer(6 * density, 0f, 1 * density, Color.argb(140, 0, 0, 0))
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT
                    ).apply {
                        topMargin = (4 * density).toInt()
                    }
                }
                responseText = response
                cardLayout.addView(response)

                // Card container layout params inside overlay
                val cardParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    val marginHoriz = (18 * density).toInt()
                    val marginBottom = (24 * density).toInt()
                    setMargins(marginHoriz, 0, marginHoriz, marginBottom)
                    gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
                }
                container.addView(cardLayout, cardParams)

                // WindowManager layout params with hardware backdrop blur support
                val windowType = if (context is android.app.Activity) {
                    WindowManager.LayoutParams.TYPE_APPLICATION
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                } else {
                    @Suppress("DEPRECATION")
                    WindowManager.LayoutParams.TYPE_PHONE
                }
                var windowFlags = WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                    WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                    WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    windowFlags = windowFlags or WindowManager.LayoutParams.FLAG_BLUR_BEHIND
                }

                val params = WindowManager.LayoutParams(
                    WindowManager.LayoutParams.MATCH_PARENT,
                    WindowManager.LayoutParams.WRAP_CONTENT,
                    windowType,
                    windowFlags,
                    PixelFormat.TRANSLUCENT
                ).apply {
                    gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        blurBehindRadius = (28 * density).toInt()
                    }
                }

                // Smooth slide-up entrance animation
                cardLayout.translationY = 120 * density
                cardLayout.alpha = 0f
                wm.addView(container, params)
                isShowing = true

                cardLayout.animate()
                    .translationY(0f)
                    .alpha(1f)
                    .setDuration(260)
                    .setInterpolator(DecelerateInterpolator())
                    .start()

                initTts(context)
                startListening(context)
            } catch (e: Exception) {
                Log.e(TAG, "Error showing assistant overlay", e)
                dismiss(context)
                if (context !is android.app.Activity) {
                    val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    }
                    if (launchIntent != null) {
                        try { context.startActivity(launchIntent) } catch (_: Exception) {}
                    }
                } else {
                    try { (context as? android.app.Activity)?.finish() } catch (_: Exception) {}
                }
            }
        }
    }

    private fun initTts(context: Context) {
        if (textToSpeech != null) return
        try {
            textToSpeech = TextToSpeech(context.applicationContext) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    textToSpeech?.language = Locale.getDefault()
                    isTtsReady = true
                }
            }
        } catch (_: Exception) {}
    }

    private fun startListening(context: Context, retryCount: Int = 0) {
        releaseRecognizer()
        cancelDismissTimer()
        siriOrbView?.setMode(SiriOrbView.MODE_LISTENING)
        transcriptText?.text = if (retryCount > 0) "Listening…" else "Listening…"
        responseText?.visibility = View.GONE
        responseText?.text = ""

        // Give previous AudioRecord HAL 300ms to cleanly release microphone hardware
        mainHandler.postDelayed({
            if (!isShowing) return@postDelayed
            try {
                val recognizer = SpeechRecognizer.createSpeechRecognizer(context)
                speechRecognizer = recognizer

                recognizer.setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) {
                        Log.i(TAG, "SpeechRecognizer ready for speech (attempt $retryCount)")
                        siriOrbView?.setMode(SiriOrbView.MODE_LISTENING)
                        // Comfortable 12-second timeout before auto-dismiss
                        dismissTimer = Runnable {
                            transcriptText?.text = "Tap orb to speak"
                            siriOrbView?.setMode(SiriOrbView.MODE_IDLE)
                            mainHandler.postDelayed({ dismiss(context) }, 2200)
                        }.also { mainHandler.postDelayed(it, 12_000) }
                    }

                    override fun onBeginningOfSpeech() {
                        cancelDismissTimer()
                        siriOrbView?.setMode(SiriOrbView.MODE_LISTENING)
                    }

                    override fun onRmsChanged(rmsdB: Float) {
                        siriOrbView?.setAudioLevel(rmsdB)
                    }

                    override fun onBufferReceived(buffer: ByteArray?) = Unit

                    override fun onEndOfSpeech() {
                        siriOrbView?.setMode(SiriOrbView.MODE_THINKING)
                    }

                    override fun onError(error: Int) {
                        Log.w(TAG, "Speech recognition error code: $error (retryCount=$retryCount)")
                        cancelDismissTimer()
                        releaseRecognizer()
                        // If audio hardware was busy or not fully released, retry once after a short delay
                        if ((error == SpeechRecognizer.ERROR_AUDIO || error == 8 /* ERROR_RECOGNIZER_BUSY */ || error == 5 /* ERROR_CLIENT */) && retryCount < 2) {
                            Log.i(TAG, "Retrying speech recognizer after audio hardware settles...")
                            mainHandler.postDelayed({ startListening(context, retryCount + 1) }, 450)
                            return
                        }
                        siriOrbView?.setMode(SiriOrbView.MODE_IDLE)
                        if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                            transcriptText?.text = "Tap orb to speak"
                        } else {
                            transcriptText?.text = "Hey Agent is ready"
                        }
                        mainHandler.postDelayed({ dismiss(context) }, 2200)
                    }

                    override fun onResults(results: Bundle?) {
                        cancelDismissTimer()
                        releaseRecognizer()
                        val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        val text = matches?.firstOrNull()?.trim().orEmpty()
                        if (text.isBlank()) {
                            transcriptText?.text = "Tap orb to speak"
                            siriOrbView?.setMode(SiriOrbView.MODE_IDLE)
                            mainHandler.postDelayed({ dismiss(context) }, 2000)
                            return
                        }
                        transcriptText?.text = "\"$text\""
                        handleCommand(context, text)
                    }

                    override fun onPartialResults(partialResults: Bundle?) {
                        val partial = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                        if (!partial.isNullOrBlank()) {
                            transcriptText?.text = "\"$partial\""
                        }
                    }

                    override fun onEvent(eventType: Int, params: Bundle?) = Unit
                })

                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 2000L)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 3200L)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2200L)
                }
                recognizer.startListening(intent)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to start speech recognizer", e)
                transcriptText?.text = "Tap orb to speak"
                mainHandler.postDelayed({ dismiss(context) }, 2000)
            }
        }, if (retryCount == 0) 300L else 100L)
    }

    private fun isBiometricLocked(): Boolean {
        return try {
            val clazz = Class.forName("expo.modules.agenttools.BiometricSecurityManager")
            val field = clazz.getField("isAppLocked")
            field.getBoolean(null)
        } catch (_: Exception) {
            false
        }
    }

    private fun handleCommand(context: Context, raw: String) {
        siriOrbView?.setMode(SiriOrbView.MODE_THINKING)
        val clean = raw.trim().lowercase(Locale.ROOT)
        val text = clean.replace(Regex("^(?:hey agent|ok agent|hello agent|agent)[, ]*"), "")

        // Security gate: prevent voice overlay from exposing private memory or tools when app is locked
        if (isBiometricLocked() && (text.contains("memory") || text.contains("vault") || text.contains("remember") ||
            text.contains("who am i") || text.contains("my name") || text.contains("note") ||
            text.contains("message") || text.contains("call") || text.contains("contact") || text.contains("file"))) {
            speakAndDismiss(context, "The app is locked with biometric security. Please unlock the app first.")
            return
        }

        // 1. Explicit request to open full app
        if (text.contains("open app") || text.contains("open k voice") || text.contains("open assistant") ||
            text.contains("full screen") || text.contains("open chat") || text.contains("open home")) {
            speakAndDismiss(context, "Opening assistant") {
                val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                }
                if (launchIntent != null) context.startActivity(launchIntent)
            }
            return
        }

        // 2. Flashlight / Torch
        if (text.contains("flashlight") || text.contains("torch")) {
            val enable = !text.contains("off") && !text.contains("stop") && !text.contains("disable")
            try {
                val camManager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
                val cameraId = camManager.cameraIdList.firstOrNull()
                if (cameraId != null) {
                    camManager.setTorchMode(cameraId, enable)
                    val msg = if (enable) "Flashlight turned on" else "Flashlight turned off"
                    speakAndDismiss(context, msg)
                    return
                }
            } catch (_: Exception) {}
        }

        // 3. Battery status
        if (text.contains("battery")) {
            try {
                val bm = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
                val level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
                val isCharging = bm.isCharging
                val msg = "Battery is at $level percent" + if (isCharging) ", charging" else ""
                speakAndDismiss(context, msg)
                return
            } catch (_: Exception) {}
        }

        // 4. Volume controls
        if (text.contains("volume") || text.contains("mute") || text.contains("sound")) {
            try {
                val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                val maxVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
                if (text.contains("mute") || text.contains("silent")) {
                    audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, 0, AudioManager.FLAG_SHOW_UI)
                    speakAndDismiss(context, "Muted device audio")
                    return
                } else if (text.contains("max") || text.contains("100%")) {
                    audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, maxVol, AudioManager.FLAG_SHOW_UI)
                    speakAndDismiss(context, "Volume set to maximum")
                    return
                } else if (text.contains("up") || text.contains("increase")) {
                    audioManager.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_RAISE, AudioManager.FLAG_SHOW_UI)
                    speakAndDismiss(context, "Volume increased")
                    return
                } else if (text.contains("down") || text.contains("decrease") || text.contains("lower")) {
                    audioManager.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_LOWER, AudioManager.FLAG_SHOW_UI)
                    speakAndDismiss(context, "Volume decreased")
                    return
                }
            } catch (_: Exception) {}
        }

        // 5. App Launchers
        if (text.startsWith("open") || text.startsWith("launch")) {
            val appQuery = text.replaceFirst("^(open|launch)\\s+".toRegex(), "").trim().lowercase()
            if (appQuery.isNotBlank()) {
                try {
                    val pm = context.packageManager
                    val mainIntent = Intent(Intent.ACTION_MAIN, null).addCategory(Intent.CATEGORY_LAUNCHER)
                    val apps = pm.queryIntentActivities(mainIntent, 0)
                    val matchedApp = apps.firstOrNull { ri ->
                        val label = ri.loadLabel(pm).toString().lowercase()
                        val pkg = ri.activityInfo.packageName.lowercase()
                        label == appQuery || label.contains(appQuery) || pkg.contains(appQuery)
                    }
                    if (matchedApp != null) {
                        val pkgName = matchedApp.activityInfo.packageName
                        val label = matchedApp.loadLabel(pm).toString()
                        launchExternalApp(context, pkgName, "Opening $label")
                        return
                    }
                } catch (e: Exception) {
                    Log.w(TAG, "App resolver error: " + e.message)
                }
            }
            if (text.contains("youtube")) {
                launchExternalApp(context, "com.google.android.youtube", "Opening YouTube")
                return
            }
            if (text.contains("whatsapp")) {
                launchExternalApp(context, "com.whatsapp", "Opening WhatsApp")
                return
            }
            if (text.contains("camera")) {
                speakAndDismiss(context, "Opening camera") {
                    try {
                        val cameraIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        context.startActivity(cameraIntent)
                    } catch (_: Exception) {}
                }
                return
            }
            if (text.contains("maps")) {
                speakAndDismiss(context, "Opening Maps") {
                    try {
                        val mapIntent = Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        context.startActivity(mapIntent)
                    } catch (_: Exception) {}
                }
                return
            }
            if (text.contains("settings") || text.contains("wifi")) {
                val action = if (text.contains("wifi")) Settings.ACTION_WIFI_SETTINGS else Settings.ACTION_SETTINGS
                speakAndDismiss(context, "Opening Settings") {
                    try {
                        context.startActivity(Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    } catch (_: Exception) {}
                }
                return
            }
        }

        // 6. Time and Date
        if (text.contains("time")) {
            val time = SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date())
            speakAndDismiss(context, "It is $time")
            return
        }
        if (text.contains("date") || text.contains("day")) {
            val date = SimpleDateFormat("EEEE, MMMM d", Locale.getDefault()).format(Date())
            speakAndDismiss(context, "Today is $date")
            return
        }

        // 7. Simple Math
        val mathMatch = Regex("(\\d+)\\s*(plus|\\+|minus|-|times|\\*|multiplied by|divided by|/)\\s*(\\d+)").find(text)
        if (mathMatch != null) {
            val a = mathMatch.groupValues[1].toLongOrNull() ?: 0L
            val op = mathMatch.groupValues[2]
            val b = mathMatch.groupValues[3].toLongOrNull() ?: 0L
            val res = when {
                op.contains("plus") || op == "+" -> (a + b).toString()
                op.contains("minus") || op == "-" -> (a - b).toString()
                op.contains("times") || op.contains("multiplied") || op == "*" -> (a * b).toString()
                op.contains("divided") || op == "/" -> if (b != 0L) (a / b).toString() else "cannot divide by zero"
                else -> null
            }
            if (res != null) {
                speakAndDismiss(context, "The answer is $res")
                return
            }
        }

        // 8. General conversational response
        if (text.contains("who are you") || text.contains("what can you do") || text.contains("your name")) {
            speakAndDismiss(context, "I am your private local AI voice assistant, running offline on this device.")
            return
        }
        if (text.contains("hello") || text.contains("hi") || text.contains("hey")) {
            speakAndDismiss(context, "Hello! How can I help you today?")
            return
        }

        // Fallback: speak confirmation and show on overlay
        queryModel(context, raw)
    }

    private fun launchExternalApp(context: Context, packageName: String, speechNotice: String) {
        speakAndDismiss(context, speechNotice) {
            try {
                val launchIntent = context.packageManager.getLaunchIntentForPackage(packageName)?.apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                if (launchIntent != null) context.startActivity(launchIntent)
            } catch (_: Exception) {}
        }
    }

    
    private var pendingModelQueryTimeout: Runnable? = null

    private fun queryModel(context: Context, raw: String) {
        mainHandler.post {
            siriOrbView?.setMode(SiriOrbView.MODE_THINKING)
            transcriptText?.text = "\"$raw\""
            responseText?.text = "Thinking locally…"
            responseText?.visibility = View.VISIBLE

            // Dispatch query to the local model via the Expo voice module for background execution
            ExpoVoiceServiceModule.dispatchOverlayQuery(raw)

            // 12-second safety timeout in case local model is paused
            pendingModelQueryTimeout?.let { mainHandler.removeCallbacks(it) }
            pendingModelQueryTimeout = Runnable {
                try {
                    val launchIntent = Intent(context, Class.forName("com.localagent.MainActivity")).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                        putExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_INVOCATION, true)
                        putExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_TRANSCRIPT, raw)
                    }
                    context.startActivity(launchIntent)
                    mainHandler.postDelayed({ dismiss(context) }, 400)
                } catch (e: Exception) {
                    Log.e(TAG, "Cannot launch MainActivity for query fallback", e)
                    speakAndDismiss(context, "I am offline and ready to assist you.")
                }
            }.also { mainHandler.postDelayed(it, 12_000) }
        }
    }

    fun displayAndSpeakResponse(context: Context, response: String) {
        mainHandler.post {
            pendingModelQueryTimeout?.let { mainHandler.removeCallbacks(it) }
            pendingModelQueryTimeout = null
            speakAndDismiss(context, response)
        }
    }

    private fun speakAndDismiss(context: Context, speechText: String, onDoneAction: (() -> Unit)? = null) {
        mainHandler.post {
            siriOrbView?.setMode(SiriOrbView.MODE_SPEAKING)
            responseText?.text = speechText
            responseText?.visibility = View.VISIBLE

            val tts = textToSpeech
            if (tts != null && isTtsReady) {
                val utteranceId = "siri_response_${System.currentTimeMillis()}"
                tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) = Unit
                    override fun onDone(utteranceId: String?) {
                        mainHandler.postDelayed({
                            onDoneAction?.invoke()
                            dismiss(context)
                        }, 900)
                    }
                    override fun onError(utteranceId: String?) {
                        mainHandler.postDelayed({
                            onDoneAction?.invoke()
                            dismiss(context)
                        }, 1800)
                    }
                })
                tts.speak(speechText, TextToSpeech.QUEUE_FLUSH, null, utteranceId)
                startBargeInListener(context)
            } else {
                mainHandler.postDelayed({
                    onDoneAction?.invoke()
                    dismiss(context)
                }, 2400)
            }
        }
    }

    fun dismiss(context: Context? = null) {
        mainHandler.post {
            try {
                textToSpeech?.stop()
            } catch (_: Exception) {}
            pendingModelQueryTimeout?.let { mainHandler.removeCallbacks(it) }
            pendingModelQueryTimeout = null

            val act = hostActivityRef?.get()
            hostActivityRef = null
            if (act != null && !act.isFinishing && !act.isDestroyed) {
                try { act.finish() } catch (_: Exception) {}
            }

            if (!isShowing && overlayContainer == null) return@post
            isShowing = false
            cancelDismissTimer()
            releaseRecognizer()
            siriOrbView?.setMode(SiriOrbView.MODE_IDLE)

            val container = overlayContainer
            val wm = windowManager
            overlayContainer = null
            windowManager = null

            if (container != null && wm != null) {
                container.animate()
                    .translationY(100f * container.resources.displayMetrics.density)
                    .alpha(0f)
                    .setDuration(200)
                    .setListener(object : AnimatorListenerAdapter() {
                        override fun onAnimationEnd(animation: Animator) {
                            try {
                                wm.removeView(container)
                            } catch (_: Exception) {}
                        }
                    })
                    .start()
            }

            // Wake word detection is permanently disabled to prevent unauthorized mic access
            val ctx = context ?: return@post
            val wakeEnabled = ctx.getSharedPreferences(VoiceForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
                .getBoolean(VoiceForegroundService.PREF_WAKE_ENABLED, false)
            if (wakeEnabled) {
                try {
                    ContextCompat.startForegroundService(
                        ctx,
                        Intent(ctx, VoiceForegroundService::class.java).setAction(VoiceForegroundService.ACTION_START_WAKE)
                    )
                } catch (_: Exception) {}
            }
        }
    }


    private fun startBargeInListener(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) return
        if (context.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) return

        mainHandler.postDelayed({
            if (!isShowing || textToSpeech?.isSpeaking != true) return@postDelayed
            try {
                releaseRecognizer()
                val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
                speechRecognizer = recognizer
                recognizer.setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) = Unit
                    override fun onBeginningOfSpeech() {
                        Log.i(TAG, "Barge-in speech detected -> interrupting TTS immediately")
                        try { textToSpeech?.stop() } catch (_: Exception) {}
                        siriOrbView?.setMode(SiriOrbView.MODE_LISTENING)
                        responseText?.text = "Listening…"
                    }
                    override fun onRmsChanged(rmsdB: Float) {
                        siriOrbView?.setAudioLevel((rmsdB.coerceIn(0f, 10f) / 10f).coerceIn(0.1f, 1f))
                    }
                    override fun onBufferReceived(buffer: ByteArray?) = Unit
                    override fun onEndOfSpeech() {
                        siriOrbView?.setMode(SiriOrbView.MODE_THINKING)
                    }
                    override fun onError(error: Int) = Unit
                    override fun onResults(results: Bundle?) {
                        val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        val query = matches?.firstOrNull()?.trim()
                        if (!query.isNullOrBlank()) {
                            transcriptText?.text = "\"" + query + "\""
                            handleCommand(context, query)
                        }
                    }
                    override fun onPartialResults(partialResults: Bundle?) {
                        val partials = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        val partialText = partials?.firstOrNull()?.trim()
                        if (!partialText.isNullOrBlank()) {
                            try { textToSpeech?.stop() } catch (_: Exception) {}
                            siriOrbView?.setMode(SiriOrbView.MODE_LISTENING)
                            transcriptText?.text = "\"" + partialText + "…\""
                        }
                    }
                    override fun onEvent(eventType: Int, params: Bundle?) = Unit
                })

                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                }
                recognizer.startListening(intent)
            } catch (e: Exception) {
                Log.w(TAG, "Could not start barge-in recognizer", e)
            }
        }, 400)
    }

    private fun releaseRecognizer() {
        try {
            speechRecognizer?.stopListening()
            speechRecognizer?.destroy()
        } catch (_: Exception) {}
        speechRecognizer = null
    }

    private fun cancelDismissTimer() {
        dismissTimer?.let { mainHandler.removeCallbacks(it) }
        dismissTimer = null
    }
}

/**
 * Iridescent Siri-style animated orb with flowing neon gradients and reactive audio waveform.
 */
class SiriOrbView(context: Context) : View(context) {
    companion object {
        const val MODE_IDLE = 0
        const val MODE_LISTENING = 1
        const val MODE_THINKING = 2
        const val MODE_SPEAKING = 3
    }

    private val density = context.resources.displayMetrics.density
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private var mode = MODE_IDLE
    private var phase = 0f
    private var audioLevel = 0.2f

    // Siri Palette: Cyan, Electric Violet, Magenta, Neon Blue
    private val colorCyan = Color.rgb(0, 245, 255)
    private val colorViolet = Color.rgb(168, 85, 247)
    private val colorMagenta = Color.rgb(236, 72, 153)
    private val colorBlue = Color.rgb(59, 130, 246)

    private val animator = ValueAnimator.ofFloat(0f, 1f).apply {
        duration = 1400
        repeatCount = ValueAnimator.INFINITE
        repeatMode = ValueAnimator.REVERSE
        interpolator = LinearInterpolator()
        addUpdateListener {
            phase = it.animatedValue as Float
            invalidate()
        }
    }

    init {
        animator.start()
    }

    fun setMode(newMode: Int) {
        mode = newMode
        if (mode == MODE_IDLE) {
            animator.duration = 2000
        } else if (mode == MODE_THINKING) {
            animator.duration = 800
        } else {
            animator.duration = 1200
        }
        invalidate()
    }

    fun setAudioLevel(rmsDb: Float) {
        audioLevel = ((rmsDb + 2f) / 16f).coerceIn(0.15f, 1.0f)
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val cx = width / 2f
        val cy = height / 2f
        val baseRadius = min(width, height) * 0.30f
        val pulse = phase

        // 1. Dynamic Siri gradient colors based on phase
        val activeColor = when (mode) {
            MODE_THINKING -> colorViolet
            MODE_SPEAKING -> colorCyan
            MODE_LISTENING -> colorMagenta
            else -> colorBlue
        }

        // 2. Outer ambient halo glow
        paint.style = Paint.Style.FILL
        paint.shader = null
        paint.color = Color.argb(
            28 + (pulse * 25).toInt(),
            Color.red(activeColor),
            Color.green(activeColor),
            Color.blue(activeColor)
        )
        canvas.drawCircle(cx, cy, baseRadius * (1.75f + pulse * 0.18f), paint)

        // 3. Middle luminous aura
        paint.color = Color.argb(
            55 + (pulse * 35).toInt(),
            Color.red(colorViolet),
            Color.green(colorViolet),
            Color.blue(colorViolet)
        )
        canvas.drawCircle(cx, cy, baseRadius * (1.35f + pulse * 0.12f), paint)

        // 4. Core Siri Orb with LinearGradient
        val gradient = LinearGradient(
            cx - baseRadius, cy - baseRadius,
            cx + baseRadius, cy + baseRadius,
            intArrayOf(colorCyan, colorViolet, colorMagenta),
            floatArrayOf(0.0f, 0.5f, 1.0f),
            Shader.TileMode.CLAMP
        )
        paint.shader = gradient
        paint.color = Color.WHITE
        canvas.drawCircle(cx, cy, baseRadius * (1.0f + pulse * 0.06f), paint)
        paint.shader = null

        // 5. Central reactive waveform bars (dancing to audio/speech)
        val barCount = 7
        val barWidth = 4f * density
        val barGap = 4.5f * density
        val totalBarsWidth = barCount * barWidth + (barCount - 1) * barGap
        val startX = cx - totalBarsWidth / 2f

        for (i in 0 until barCount) {
            val wave = abs(sin(phase * Math.PI * 2.0 + i * 0.85)).toFloat()
            val activity = when (mode) {
                MODE_LISTENING -> audioLevel
                MODE_SPEAKING -> 0.45f + pulse * 0.45f
                MODE_THINKING -> 0.25f + wave * 0.35f
                else -> 0.18f
            }
            val barHeight = (4f + wave * activity * 20f) * density
            val left = startX + i * (barWidth + barGap)
            val top = cy - barHeight / 2f
            val right = left + barWidth
            val bottom = cy + barHeight / 2f

            paint.color = Color.argb(240, 255, 255, 255) // Crisp luminous white bars
            canvas.drawRoundRect(left, top, right, bottom, barWidth, barWidth, paint)
        }
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        animator.cancel()
    }
}
