package com.localagent.voice.stt

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Android SpeechRecognizer wrapper implementing SpeechRecognitionEngine.
 * Can be explicitly configured by the user when preferred over Sherpa-ONNX.
 */
class SpeechRecognizerEngine(
    private val context: Context
) : SpeechRecognitionEngine, RecognitionListener {

    companion object {
        private const val TAG = "SpeechRecognizerEngine"
    }

    override val engineName: String = "Android-SpeechRecognizer"

    private val initialized = AtomicBoolean(false)
    private val recognizing = AtomicBoolean(false)

    override val isInitialized: Boolean get() = initialized.get()
    override val isRecognizing: Boolean get() = recognizing.get()

    private var externalListener: SpeechRecognitionEngine.RecognitionListener? = null
    private var speechRecognizer: SpeechRecognizer? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var currentLanguage: String = "en-US"

    override fun initialize(modelDirectory: String?, language: String): Boolean {
        currentLanguage = language
        mainHandler.post {
            try {
                if (SpeechRecognizer.isRecognitionAvailable(context)) {
                    speechRecognizer?.destroy()
                    speechRecognizer = SpeechRecognizer.createSpeechRecognizer(context).apply {
                        setRecognitionListener(this@SpeechRecognizerEngine)
                    }
                    initialized.set(true)
                    Log.i(TAG, "Android SpeechRecognizer initialized successfully")
                } else {
                    Log.w(TAG, "SpeechRecognizer is not available on this device")
                    initialized.set(false)
                }
            } catch (e: Exception) {
                Log.e(TAG, "Failed creating SpeechRecognizer", e)
                initialized.set(false)
            }
        }
        return true
    }

    override fun startRecognition(): Boolean {
        mainHandler.post {
            try {
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, currentLanguage)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                }
                speechRecognizer?.startListening(intent)
                recognizing.set(true)
                Log.i(TAG, "Android SpeechRecognizer started listening")
            } catch (e: Exception) {
                Log.e(TAG, "Error starting SpeechRecognizer", e)
                recognizing.set(false)
                externalListener?.onError("START_ERROR", e.message ?: "Failed to start listening")
            }
        }
        return true
    }

    override fun stopRecognition(): Boolean {
        mainHandler.post {
            try {
                speechRecognizer?.stopListening()
            } catch (e: Exception) {
                Log.w(TAG, "Error stopping SpeechRecognizer", e)
            }
            recognizing.set(false)
        }
        return true
    }

    override fun acceptAudioFrame(pcmBytes: ByteArray, sampleCount: Int) {
        // Android SpeechRecognizer operates on its own internal audio capture session
    }

    override fun reset() {
        stopRecognition()
    }

    override fun release() {
        mainHandler.post {
            try {
                speechRecognizer?.destroy()
            } catch (e: Exception) {
                Log.w(TAG, "Error destroying SpeechRecognizer", e)
            }
            speechRecognizer = null
            recognizing.set(false)
            initialized.set(false)
        }
    }

    override fun setListener(listener: SpeechRecognitionEngine.RecognitionListener?) {
        this.externalListener = listener
    }

    // --- RecognitionListener overrides ---

    override fun onReadyForSpeech(params: Bundle?) {}
    override fun onBeginningOfSpeech() {}
    override fun onRmsChanged(rmsdB: Float) {}
    override fun onBufferReceived(buffer: ByteArray?) {}
    override fun onEndOfSpeech() { recognizing.set(false) }

    override fun onError(error: Int) {
        recognizing.set(false)
        Log.w(TAG, "SpeechRecognizer error: $error")
        externalListener?.onError("SR_ERROR_$error", "SpeechRecognizer error code $error")
    }

    override fun onResults(results: Bundle?) {
        recognizing.set(false)
        val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
        val text = matches?.firstOrNull() ?: ""
        if (text.isNotEmpty()) {
            externalListener?.onFinalResult(text, 1.0f)
        }
    }

    override fun onPartialResults(partialResults: Bundle?) {
        val matches = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
        val text = matches?.firstOrNull() ?: ""
        if (text.isNotEmpty()) {
            externalListener?.onPartialResult(text, 0.5f)
        }
    }

    override fun onEvent(eventType: Int, params: Bundle?) {}
}
