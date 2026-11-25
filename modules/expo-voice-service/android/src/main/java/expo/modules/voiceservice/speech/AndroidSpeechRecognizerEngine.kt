package expo.modules.voiceservice.speech

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log

/**
 * On-Device Platform SpeechRecognizer Implementation.
 *
 * Utilizes Android framework's built-in RecognitionService with zero APK footprint
 * and hardware optimization.
 */
class AndroidSpeechRecognizerEngine(
    private val context: Context
) : SpeechRecognitionEngine {

    companion object {
        private const val TAG = "AndroidSpeechEngine"
        const val ENGINE_ID = "android_native_speech"
    }

    override val engineId: String = ENGINE_ID
    override val name: String = "Android Platform Speech Recognizer"
    override val supportsOffline: Boolean = true
    override val supportsStreaming: Boolean = true

    private var speechRecognizer: SpeechRecognizer? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var currentConfig: SpeechRecognitionEngine.RecognitionConfig = SpeechRecognitionEngine.RecognitionConfig()
    private var currentSessionId: String? = null

    private var onPartialCallback: ((String) -> Unit)? = null
    private var onFinalCallback: ((SpeechRecognitionEngine.RecognitionResult) -> Unit)? = null
    private var onErrorCallback: ((String) -> Unit)? = null

    override fun initialize(config: SpeechRecognitionEngine.RecognitionConfig): Boolean {
        currentConfig = config
        return SpeechRecognizer.isRecognitionAvailable(context)
    }

    override fun startListening(
        sessionId: String,
        onPartialResult: (String) -> Unit,
        onFinalResult: (SpeechRecognitionEngine.RecognitionResult) -> Unit,
        onError: (String) -> Unit
    ) {
        currentSessionId = sessionId
        onPartialCallback = onPartialResult
        onFinalCallback = onFinalResult
        onErrorCallback = onError

        mainHandler.post {
            try {
                if (speechRecognizer == null) {
                    speechRecognizer = SpeechRecognizer.createSpeechRecognizer(context)
                }
                speechRecognizer?.setRecognitionListener(createListener(sessionId))

                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, currentConfig.language)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                    if (currentConfig.preferOffline) {
                        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                    }
                }

                speechRecognizer?.startListening(intent)
                Log.i(TAG, "SpeechRecognizer started for session $sessionId")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to start SpeechRecognizer: ${e.message}", e)
                onErrorCallback?.invoke("Start listening failed: ${e.message}")
            }
        }
    }

    override fun processAudioChunk(pcmChunk: ShortArray, length: Int) {
        // Platform SpeechRecognizer accesses microphone directly via framework service.
        // For custom raw PCM injection, SherpaOnnxEngine is utilized.
    }

    override fun stopListening() {
        currentSessionId = null
        mainHandler.post {
            try {
                speechRecognizer?.stopListening()
            } catch (e: Exception) {
                Log.w(TAG, "Stop listening error: ${e.message}")
            }
        }
    }

    override fun release() {
        currentSessionId = null
        mainHandler.post {
            try {
                speechRecognizer?.destroy()
                speechRecognizer = null
            } catch (e: Exception) {
                Log.w(TAG, "Release error: ${e.message}")
            }
        }
    }

    private fun createListener(boundSessionId: String): RecognitionListener {
        return object : RecognitionListener {
            private fun isCurrentSession(): Boolean = currentSessionId == boundSessionId

            override fun onReadyForSpeech(params: Bundle?) {
                if (!isCurrentSession()) return
                Log.d(TAG, "onReadyForSpeech")
            }

            override fun onBeginningOfSpeech() {
                if (!isCurrentSession()) return
                Log.d(TAG, "onBeginningOfSpeech")
            }

            override fun onRmsChanged(rmsdB: Float) {}

            override fun onBufferReceived(buffer: ByteArray?) {}

            override fun onEndOfSpeech() {
                if (!isCurrentSession()) return
                Log.d(TAG, "onEndOfSpeech")
            }

            override fun onError(error: Int) {
                if (!isCurrentSession()) return
                val errorMsg = when (error) {
                    SpeechRecognizer.ERROR_NO_MATCH -> "No speech recognized"
                    SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Speech input timeout"
                    SpeechRecognizer.ERROR_AUDIO -> "Audio recording error"
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Missing audio permission"
                    SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Recognizer is busy"
                    else -> "Speech recognition error code: $error"
                }
                Log.w(TAG, "SpeechRecognizer error: $errorMsg")
                onErrorCallback?.invoke(errorMsg)
            }

            override fun onResults(results: Bundle?) {
                if (!isCurrentSession()) return
                val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                val text = matches?.firstOrNull() ?: ""
                val confidences = results?.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES)
                val confidence = confidences?.firstOrNull() ?: 0.9f

                Log.i(TAG, "Final recognition result: '$text' (conf=$confidence)")
                onFinalCallback?.invoke(
                    SpeechRecognitionEngine.RecognitionResult(
                        text = text,
                        isFinal = true,
                        confidence = confidence,
                        engineId = ENGINE_ID
                    )
                )
            }

            override fun onPartialResults(partialResults: Bundle?) {
                if (!isCurrentSession()) return
                val matches = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                val text = matches?.firstOrNull() ?: ""
                if (text.isNotBlank()) {
                    onPartialCallback?.invoke(text)
                }
            }

            override fun onEvent(eventType: Int, params: Bundle?) {}
        }
    }
}
