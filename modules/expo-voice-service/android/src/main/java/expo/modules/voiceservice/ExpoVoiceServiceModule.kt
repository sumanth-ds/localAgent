package expo.modules.voiceservice

import android.content.Context
import android.content.BroadcastReceiver
import android.content.Intent
import android.content.IntentFilter
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.service.voice.VoiceInteractionService
import android.provider.Settings
import android.content.ComponentName
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Locale
import java.util.UUID

class ExpoVoiceServiceModule : Module(), TextToSpeech.OnInitListener {
    private var isMuted = false
    private var speechRecognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var isTtsInitialized = false
    private val mainHandler = Handler(Looper.getMainLooper())
    private var isListening = false
    private var isRecognizerBusy = false
    private var wakeBroadcastReceiver: BroadcastReceiver? = null

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            isTtsInitialized = true
            // Use device locale; fall back to en-US if not supported
            val locale = Locale.getDefault()
            val result = tts?.setLanguage(locale)
            if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                tts?.setLanguage(Locale.US)
            }
            tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {
                    sendEvent("onTtsStart", mapOf("utteranceId" to (utteranceId ?: "")))
                }
                override fun onDone(utteranceId: String?) {
                    sendEvent("onTtsDone", mapOf("utteranceId" to (utteranceId ?: "")))
                }
                override fun onStop(utteranceId: String?, interrupted: Boolean) {
                    sendEvent("onTtsDone", mapOf("utteranceId" to (utteranceId ?: ""), "interrupted" to interrupted))
                }
                override fun onError(utteranceId: String?) {
                    sendEvent("onTtsError", mapOf("utteranceId" to (utteranceId ?: ""), "error" to "TTS playback failed"))
                }
            })
        }
    }

    private fun ensureTts() {
        if (tts == null) {
            val context = appContext.reactContext ?: return
            tts = TextToSpeech(context, this)
        }
    }

    /**
     * Safely destroys the current recognizer, then runs [onReady] after a small delay
     * so the Android speech framework can fully release its binder before we create a new one.
     */
    private fun destroyRecognizerThen(delayMs: Long = 200L, onReady: () -> Unit) {
        try {
            speechRecognizer?.cancel()
            speechRecognizer?.destroy()
        } catch (_: Exception) {}
        speechRecognizer = null
        isListening = false
        isRecognizerBusy = false
        mainHandler.postDelayed({ onReady() }, delayMs)
    }

    override fun definition() = ModuleDefinition {
        Name("ExpoVoiceService")

        Events(
            "onWakeWordDetected",
            "onWakeWordReady",
            "onWakeWordError",
            "onAudioAmplitude",
            "onSpeechEndpoint",
            "onSpeechReady",
            "onSpeechStart",
            "onSpeechRms",
            "onSpeechPartialResults",
            "onSpeechResults",
            "onSpeechError",
            "onTtsStart",
            "onTtsDone",
            "onTtsError"
        )

        OnCreate {
            mainHandler.post { ensureTts() }
            val context = appContext.reactContext
            if (context != null && wakeBroadcastReceiver == null) {
                val receiver = object : BroadcastReceiver() {
                    override fun onReceive(context: Context?, intent: Intent?) {
                        when (intent?.action) {
                            VoiceForegroundService.ACTION_WAKE_READY -> sendEvent("onWakeWordReady", mapOf("ready" to true))
                            VoiceForegroundService.ACTION_WAKE_DETECTED -> sendEvent("onWakeWordDetected", mapOf("phrase" to "hey agent"))
                            VoiceForegroundService.ACTION_WAKE_ERROR -> sendEvent(
                                "onWakeWordError",
                                mapOf("message" to (intent.getStringExtra(VoiceForegroundService.EXTRA_ERROR) ?: "Wake phrase detector failed")),
                            )
                        }
                    }
                }
                val filter = IntentFilter().apply {
                    addAction(VoiceForegroundService.ACTION_WAKE_READY)
                    addAction(VoiceForegroundService.ACTION_WAKE_DETECTED)
                    addAction(VoiceForegroundService.ACTION_WAKE_ERROR)
                }
                wakeBroadcastReceiver = receiver
                ContextCompat.registerReceiver(context, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
            }
        }

        OnDestroy {
            appContext.reactContext?.let { context ->
                try { wakeBroadcastReceiver?.let { context.unregisterReceiver(it) } } catch (_: Exception) {}
                wakeBroadcastReceiver = null
            }
            mainHandler.post {
                try {
                    speechRecognizer?.cancel()
                    speechRecognizer?.destroy()
                    speechRecognizer = null
                } catch (_: Exception) {}
                try {
                    tts?.stop()
                    tts?.shutdown()
                    tts = null
                } catch (_: Exception) {}
            }
        }

        AsyncFunction("startWakeWordDetection") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            if (androidx.core.content.ContextCompat.checkSelfPermission(context, android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                sendEvent("onWakeWordError", mapOf("message" to "Allow microphone access before enabling Hey Agent."))
                return@AsyncFunction false
            }
            try {
                ContextCompat.startForegroundService(context, Intent(context, VoiceForegroundService::class.java).setAction(VoiceForegroundService.ACTION_START_WAKE))
            } catch (_: Exception) { return@AsyncFunction false }
            true
        }

        AsyncFunction("stopWakeWordDetection") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            context.getSharedPreferences(VoiceForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
                .edit().putBoolean(VoiceForegroundService.PREF_WAKE_ENABLED, false).apply()
            try { context.stopService(Intent(context, VoiceForegroundService::class.java)) } catch (_: Exception) {}
            true
        }

        AsyncFunction("pauseWakeWordDetection") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            try { context.stopService(Intent(context, VoiceForegroundService::class.java)) } catch (_: Exception) {}
            true
        }

        AsyncFunction("startVoiceCapture") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            try {
                ContextCompat.startForegroundService(context, Intent(context, VoiceForegroundService::class.java).setAction(VoiceForegroundService.ACTION_START_CAPTURE))
            } catch (_: Exception) {}
            true
        }

        AsyncFunction("stopVoiceCapture") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            try { context.stopService(Intent(context, VoiceForegroundService::class.java)) } catch (_: Exception) {}
            true
        }

        // ─── Real Native Android Speech-To-Text ──────────────────────────────────
        AsyncFunction("startSpeechRecognition") { language: String? ->
            val context = appContext.reactContext ?: return@AsyncFunction false

            mainHandler.post {
                // Tear down any previous session first, then start fresh after a delay
                destroyRecognizerThen(delayMs = 250L) {
                    startRecognitionSession(context, language)
                }
            }
            true
        }

        AsyncFunction("stopSpeechRecognition") {
            mainHandler.post {
                try {
                    speechRecognizer?.cancel()
                } catch (_: Exception) {}
                isListening = false
                isRecognizerBusy = false
            }
            true
        }

        AsyncFunction("cancelSpeechRecognition") {
            mainHandler.post {
                try {
                    speechRecognizer?.cancel()
                } catch (_: Exception) {}
                isListening = false
                isRecognizerBusy = false
            }
            true
        }

        Function("isSTTAvailable") {
            val context = appContext.reactContext ?: return@Function false
            android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S &&
                SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
        }

        Function("isDefaultVoiceAssistant") {
            val context = appContext.reactContext ?: return@Function false
            VoiceInteractionService.isActiveService(
                context,
                ComponentName(context, LocalAssistantVoiceInteractionService::class.java)
            )
        }

        AsyncFunction("openVoiceAssistantSettings") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            try {
                // Some OEM role-request activities close without showing a chooser.
                // Default apps settings exposes the Digital assistant app selector
                // and works on devices where the role request UI is unavailable.
                val settingsIntents = listOf(
                    Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS),
                    Intent(Settings.ACTION_VOICE_INPUT_SETTINGS),
                )
                for (intent in settingsIntents) {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    if (intent.resolveActivity(context.packageManager) != null) {
                        context.startActivity(intent)
                        return@AsyncFunction true
                    }
                }
                false
            } catch (_: Exception) {
                false
            }
        }

        Function("consumeAssistantInvocation") {
            val emptyResult = mapOf("invoked" to false, "transcript" to "")
            val activity = appContext.currentActivity ?: return@Function emptyResult
            val intent = activity.intent ?: return@Function emptyResult
            val invoked = intent.getBooleanExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_INVOCATION, false)
            if (!invoked) return@Function emptyResult
            val transcript = intent.getStringExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_TRANSCRIPT).orEmpty()
            intent.removeExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_INVOCATION)
            intent.removeExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_TRANSCRIPT)
            mapOf("invoked" to true, "transcript" to transcript)
        }

        // ─── Real Native Android Text-To-Speech ──────────────────────────────────
        AsyncFunction("speak") { text: String, rate: Double, pitch: Double ->
            mainHandler.post {
                ensureTts()
                if (tts != null) {
                    try {
                        val uid = UUID.randomUUID().toString()
                        tts?.setSpeechRate(rate.toFloat().coerceIn(0.5f, 2.0f))
                        tts?.setPitch(pitch.toFloat().coerceIn(0.5f, 2.0f))
                        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, uid)
                    } catch (e: Exception) {
                        sendEvent("onTtsError", mapOf("error" to (e.message ?: "TTS error")))
                    }
                }
            }
            true
        }

        AsyncFunction("stopSpeaking") {
            mainHandler.post { try { tts?.stop() } catch (_: Exception) {} }
            true
        }

        Function("isSpeaking") { tts?.isSpeaking ?: false }
        Function("isTTSAvailable") { isTtsInitialized && tts != null }
        Function("setMuted") { muted: Boolean -> isMuted = muted }

        Function("getAudioMetrics") {
            mapOf(
                "rms" to if (isMuted) 0.0 else 0.42,
                "peak" to if (isMuted) 0.0 else 0.78,
                "isMuted" to isMuted
            )
        }
    }

    /**
     * Creates and starts a SpeechRecognizer session.
     *
     * Use the requested/device locale, prefer offline recognition, and permit one bounded
     * retry for a transient Android client-busy error. Never keep restarting recognition.
     */
    private fun startRecognitionSession(
        context: Context,
        requestedLanguage: String?,
        clientRetryAttempt: Int = 0,
    ) {
        if (isRecognizerBusy) return
        isRecognizerBusy = true

        try {
            if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.S ||
                !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
                isRecognizerBusy = false
                sendEvent("onSpeechError", mapOf(
                    "code" to SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE,
                    "message" to "On-device speech recognition is unavailable. Install an offline speech model in Android voice settings.",
                    "soft" to false
                ))
                return
            }

            val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
            speechRecognizer = recognizer

            val langTag: String = when {
                !requestedLanguage.isNullOrBlank() -> requestedLanguage
                else -> {
                    val dev = Locale.getDefault().toLanguageTag()
                    if (dev.isNotBlank()) dev else "en-US"
                }
            }

            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, langTag)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, langTag)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 1500L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2200L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1600L)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            }

            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    isListening = true
                    sendEvent("onSpeechReady", mapOf("ready" to true))
                }

                override fun onBeginningOfSpeech() {
                    sendEvent("onSpeechStart", mapOf("started" to true))
                }

                override fun onRmsChanged(rmsdB: Float) {
                    sendEvent("onSpeechRms", mapOf("rms" to rmsdB))
                }

                override fun onBufferReceived(buffer: ByteArray?) {}

                override fun onEndOfSpeech() {
                    isListening = false
                    sendEvent("onSpeechEndpoint", mapOf("ended" to true))
                }

                override fun onError(error: Int) {
                    isListening = false
                    isRecognizerBusy = false

                    // ERROR_CLIENT (5): recognizer is briefly busy — retry once after a delay
                    if (error == SpeechRecognizer.ERROR_CLIENT && clientRetryAttempt < 1) {
                        destroyRecognizerThen(delayMs = 400L) {
                            startRecognitionSession(context, requestedLanguage, clientRetryAttempt + 1)
                        }
                        return
                    }

                    // Treat no-match, timeouts, and language warnings as soft events (not red errors)
                    val isSoft = error == SpeechRecognizer.ERROR_NO_MATCH ||
                                 error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ||
                                 error == 12 ||
                                 error == 13

                    val msg = when (error) {
                        SpeechRecognizer.ERROR_AUDIO -> "Microphone audio recording error"
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission required"
                        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Speech recognizer busy — try again"
                        12, 13,
                        SpeechRecognizer.ERROR_NO_MATCH,
                        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech recognized"
                        else -> "Speech recognition ended (code $error)"
                    }
                    sendEvent("onSpeechError", mapOf("code" to error, "message" to msg, "soft" to isSoft))
                }

                override fun onResults(results: Bundle?) {
                    isListening = false
                    isRecognizerBusy = false
                    val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val confidence = results?.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES)
                    val bestIndex = confidence?.indices?.maxByOrNull { confidence[it] }
                        ?.takeIf { it < (matches?.size ?: 0) }
                    val recognized = bestIndex?.let { matches?.getOrNull(it) } ?: matches?.firstOrNull() ?: ""
                    sendEvent("onSpeechResults", mapOf(
                        "text" to recognized,
                        "matches" to (matches ?: emptyList<String>())
                    ))
                }

                override fun onPartialResults(partialResults: Bundle?) {
                    val matches = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val partial = matches?.firstOrNull() ?: ""
                    if (partial.isNotEmpty()) {
                        sendEvent("onSpeechPartialResults", mapOf("text" to partial))
                    }
                }

                override fun onSegmentResults(segmentResults: Bundle) {
                    val matches = segmentResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val segment = matches?.firstOrNull() ?: ""
                    if (segment.isNotEmpty()) {
                        sendEvent("onSpeechPartialResults", mapOf("text" to segment))
                    }
                }

                override fun onEvent(eventType: Int, params: Bundle?) {}
            })

            recognizer.startListening(intent)
        } catch (e: Exception) {
            isListening = false
            isRecognizerBusy = false
            sendEvent("onSpeechError", mapOf(
                "code" to -1,
                "message" to (e.message ?: "Failed to start recognition"),
                "soft" to false
            ))
        }
    }

    private fun createFallbackRecognizer(context: Context): SpeechRecognizer {
        return SpeechRecognizer.createSpeechRecognizer(context)
    }

    private fun startFallbackRecognitionSession(context: Context, language: String) {
        startRecognitionSession(context, language)
    }
}
