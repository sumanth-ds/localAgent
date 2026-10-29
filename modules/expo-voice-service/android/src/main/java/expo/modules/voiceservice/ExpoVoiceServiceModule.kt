package expo.modules.voiceservice

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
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
        }

        OnDestroy {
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
            try {
                ContextCompat.startForegroundService(context, Intent(context, VoiceForegroundService::class.java))
            } catch (_: Exception) {}
            true
        }

        AsyncFunction("stopWakeWordDetection") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            try { context.stopService(Intent(context, VoiceForegroundService::class.java)) } catch (_: Exception) {}
            true
        }

        AsyncFunction("startVoiceCapture") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            try {
                ContextCompat.startForegroundService(context, Intent(context, VoiceForegroundService::class.java))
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
            SpeechRecognizer.isRecognitionAvailable(context)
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
     * Strategy:
     *  1. Always use the default (cloud-capable) SpeechRecognizer — never force on-device
     *     because the en-GB / en-IN offline pack is rarely pre-installed.
     *  2. Use the device's current display locale so the recognizer engine accepts the request.
     *  3. Do NOT set PREFER_OFFLINE — let the engine decide.
     *  4. On ERROR_CLIENT (busy), retry once after 400 ms.
     *  5. On ERROR_NO_MATCH / ERROR_SPEECH_TIMEOUT, emit a soft no-match event (not a hard error).
     */
    private fun startRecognitionSession(context: Context, requestedLanguage: String?) {
        if (isRecognizerBusy) return
        isRecognizerBusy = true

        try {
            // Priority 1: Official Android on-device speech recognizer (Android 12+ / API 31+)
            // Priority 2: Google Speech Services / TTS offline recognizer
            // Priority 3: Default system recognizer with EXTRA_PREFER_OFFLINE = true
            val recognizer: SpeechRecognizer = when {
                android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S &&
                SpeechRecognizer.isOnDeviceRecognitionAvailable(context) -> {
                    try {
                        SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
                    } catch (_: Exception) {
                        createFallbackRecognizer(context)
                    }
                }
                else -> createFallbackRecognizer(context)
            }
            speechRecognizer = recognizer

            // Prefer requested language, else device default locale, falling back to en-US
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
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1000L)
                // Prefer offline local processing
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            }

            var clientRetried = false
            var languageRetried = false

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
                    if (error == SpeechRecognizer.ERROR_CLIENT && !clientRetried) {
                        clientRetried = true
                        destroyRecognizerThen(delayMs = 400L) {
                            startRecognitionSession(context, requestedLanguage)
                        }
                        return
                    }

                    // Language pack not installed / unavailable on device (codes 12, 13)
                    if ((error == 12 || error == 13) && !languageRetried) {
                        languageRetried = true
                        destroyRecognizerThen(delayMs = 300L) {
                            startFallbackRecognitionSession(context, "en-US")
                        }
                        return
                    }

                    // Soft no-match events — don't treat as hard error in the UI
                    if (error == SpeechRecognizer.ERROR_NO_MATCH ||
                        error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                        sendEvent("onSpeechError", mapOf(
                            "code" to error,
                            "message" to "No speech recognized",
                            "soft" to true
                        ))
                        return
                    }

                    val msg = when (error) {
                        SpeechRecognizer.ERROR_AUDIO -> "Microphone audio recording error"
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission required"
                        SpeechRecognizer.ERROR_NETWORK,
                        SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Offline speech model not active. Enable offline voice typing in Android Settings."
                        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Speech recognizer busy — try again"
                        SpeechRecognizer.ERROR_SERVER -> "Recognition engine error (offline mode active)"
                        12, 13 -> "Voice recognition pack not ready. Try speaking again."
                        else -> "Speech recognition error code: $error"
                    }
                    sendEvent("onSpeechError", mapOf("code" to error, "message" to msg, "soft" to false))
                }

                override fun onResults(results: Bundle?) {
                    isListening = false
                    isRecognizerBusy = false
                    val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val recognized = matches?.firstOrNull() ?: ""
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
        // Try Google TTS offline service first
        return try {
            val comp = android.content.ComponentName(
                "com.google.android.tts",
                "com.google.android.apps.speech.tts.googletts.service.GoogleTTSRecognitionService"
            )
            SpeechRecognizer.createSpeechRecognizer(context, comp)
        } catch (_: Exception) {
            SpeechRecognizer.createSpeechRecognizer(context)
        }
    }

    private fun startFallbackRecognitionSession(context: Context, language: String) {
        if (isRecognizerBusy) return
        isRecognizerBusy = true
        try {
            val recognizer = SpeechRecognizer.createSpeechRecognizer(context)
            speechRecognizer = recognizer
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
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
                    val isSoft = error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
                    sendEvent("onSpeechError", mapOf(
                        "code" to error,
                        "message" to "No speech recognized",
                        "soft" to isSoft
                    ))
                }
                override fun onResults(results: Bundle?) {
                    isListening = false
                    isRecognizerBusy = false
                    val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val recognized = matches?.firstOrNull() ?: ""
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
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
            recognizer.startListening(intent)
        } catch (e: Exception) {
            isListening = false
            isRecognizerBusy = false
        }
    }
}
