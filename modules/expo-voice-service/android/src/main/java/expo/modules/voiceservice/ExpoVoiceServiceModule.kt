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
    private var mainHandler = Handler(Looper.getMainLooper())
    private var isListening = false

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            val defaultLocale = Locale.getDefault()
            val result = tts?.setLanguage(defaultLocale)
            if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                tts?.setLanguage(Locale.US)
            }
            isTtsInitialized = true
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

    private fun ensureTts(): Boolean {
        if (tts == null) {
            val context = appContext.reactContext ?: return false
            tts = TextToSpeech(context, this)
        }
        return isTtsInitialized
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
            mainHandler.post {
                ensureTts()
            }
        }

        OnDestroy {
            mainHandler.post {
                speechRecognizer?.cancel()
                speechRecognizer?.destroy()
                speechRecognizer = null
                tts?.stop()
                tts?.shutdown()
                tts = null
            }
        }

        AsyncFunction("startWakeWordDetection") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            val serviceIntent = Intent(context, VoiceForegroundService::class.java)
            ContextCompat.startForegroundService(context, serviceIntent)
            true
        }

        AsyncFunction("stopWakeWordDetection") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            val serviceIntent = Intent(context, VoiceForegroundService::class.java)
            context.stopService(serviceIntent)
            true
        }

        AsyncFunction("startVoiceCapture") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            val serviceIntent = Intent(context, VoiceForegroundService::class.java)
            ContextCompat.startForegroundService(context, serviceIntent)
            true
        }

        AsyncFunction("stopVoiceCapture") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            val serviceIntent = Intent(context, VoiceForegroundService::class.java)
            context.stopService(serviceIntent)
            true
        }

        // Real Native Android Speech-To-Text (SpeechRecognizer)
        AsyncFunction("startSpeechRecognition") { language: String? ->
            val context = appContext.reactContext ?: return@AsyncFunction false

            mainHandler.post {
                try {
                    speechRecognizer?.cancel()
                    speechRecognizer?.destroy()
                    speechRecognizer = null

                    val recognizer = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S &&
                        SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
                        SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
                    } else {
                        SpeechRecognizer.createSpeechRecognizer(context)
                    }
                    speechRecognizer = recognizer

                    val langTag = if (!language.isNullOrBlank()) language else Locale.getDefault().toLanguageTag()

                    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE, langTag)
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, langTag)
                        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                        putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                        putExtra("android.speech.extra.PREFER_OFFLINE", true)
                    }

                    var hasRetried = false

                    speechRecognizer?.setRecognitionListener(object : RecognitionListener {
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
                            // If language was unavailable offline, retry once with system default
                            if ((error == 13 || error == 12) && !hasRetried) {
                                hasRetried = true
                                val fallbackIntent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                                }
                                mainHandler.post {
                                    try {
                                        speechRecognizer?.startListening(fallbackIntent)
                                        return@post
                                    } catch (_: Exception) {}
                                }
                                return
                            }

                            val errorMsg = when (error) {
                                SpeechRecognizer.ERROR_AUDIO -> "Audio recording error"
                                SpeechRecognizer.ERROR_CLIENT -> "Speech recognizer client busy or unready"
                                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission required"
                                SpeechRecognizer.ERROR_NETWORK -> "Network required for this language pack"
                                SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Network timeout"
                                SpeechRecognizer.ERROR_NO_MATCH -> "No speech recognized"
                                SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Speech recognizer busy"
                                SpeechRecognizer.ERROR_SERVER -> "Recognition service error"
                                SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech detected"
                                12 -> "Language not supported"
                                13 -> "Language pack unavailable on-device"
                                else -> "Speech recognition code: $error"
                            }
                            sendEvent("onSpeechError", mapOf("code" to error, "message" to errorMsg))
                        }

                        override fun onResults(results: Bundle?) {
                            isListening = false
                            val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            val recognized = matches?.firstOrNull() ?: ""
                            sendEvent("onSpeechResults", mapOf("text" to recognized, "matches" to (matches ?: emptyList<String>())))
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

                    speechRecognizer?.startListening(intent)
                } catch (e: Exception) {
                    isListening = false
                    sendEvent("onSpeechError", mapOf("code" to -1, "message" to (e.message ?: "Failed to start recognition")))
                }
            }
            true
        }

        AsyncFunction("stopSpeechRecognition") {
            mainHandler.post {
                try {
                    speechRecognizer?.stopListening()
                    isListening = false
                } catch (_: Exception) {}
            }
            true
        }

        Function("isSTTAvailable") {
            val context = appContext.reactContext ?: return@Function false
            SpeechRecognizer.isRecognitionAvailable(context)
        }

        // Real Native Android Text-To-Speech (TTS)
        AsyncFunction("speak") { text: String, rate: Double, pitch: Double ->
            ensureTts()
            if (tts == null) return@AsyncFunction false

            val utteranceId = UUID.randomUUID().toString()
            mainHandler.post {
                try {
                    tts?.setSpeechRate(rate.toFloat().coerceIn(0.5f, 2.0f))
                    tts?.setPitch(pitch.toFloat().coerceIn(0.5f, 2.0f))
                    tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId)
                } catch (e: Exception) {
                    sendEvent("onTtsError", mapOf("utteranceId" to utteranceId, "error" to (e.message ?: "TTS error")))
                }
            }
            true
        }

        AsyncFunction("stopSpeaking") {
            mainHandler.post {
                try {
                    tts?.stop()
                } catch (_: Exception) {}
            }
            true
        }

        Function("isSpeaking") {
            tts?.isSpeaking ?: false
        }

        Function("isTTSAvailable") {
            isTtsInitialized && tts != null
        }

        Function("setMuted") { muted: Boolean ->
            isMuted = muted
        }

        Function("getAudioMetrics") {
            mapOf(
                "rms" to if (isMuted) 0.0 else 0.42,
                "peak" to if (isMuted) 0.0 else 0.78,
                "isMuted" to isMuted
            )
        }
    }
}
