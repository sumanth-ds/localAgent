package expo.modules.voiceservice

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognitionService
import android.speech.SpeechRecognizer

/** Recognition provider for legacy assistant integrations; refuses network speech fallback. */
class LocalAssistantRecognitionService : RecognitionService() {
    private var recognizer: SpeechRecognizer? = null

    override fun onStartListening(intent: Intent, callback: Callback) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            callback.error(SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE)
            return
        }

        try {
            recognizer?.destroy()
            val localRecognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this)
            recognizer = localRecognizer
            localRecognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) = callback.readyForSpeech(params ?: Bundle())
                override fun onBeginningOfSpeech() = callback.beginningOfSpeech()
                override fun onRmsChanged(rmsdB: Float) = callback.rmsChanged(rmsdB)
                override fun onBufferReceived(buffer: ByteArray?) { if (buffer != null) callback.bufferReceived(buffer) }
                override fun onEndOfSpeech() = callback.endOfSpeech()
                override fun onError(error: Int) { callback.error(error); releaseRecognizer() }
                override fun onResults(results: Bundle?) { callback.results(results ?: Bundle()); releaseRecognizer() }
                override fun onPartialResults(partialResults: Bundle?) { callback.partialResults(partialResults ?: Bundle()) }
                override fun onEvent(eventType: Int, params: Bundle?) = Unit
            })
            localRecognizer.startListening(intent)
        } catch (_: Exception) {
            releaseRecognizer()
            callback.error(SpeechRecognizer.ERROR_CLIENT)
        }
    }

    override fun onStopListening(callback: Callback) {
        try { recognizer?.stopListening() } catch (_: Exception) { callback.error(SpeechRecognizer.ERROR_CLIENT) }
    }

    override fun onCancel(callback: Callback) = releaseRecognizer()

    override fun onDestroy() {
        releaseRecognizer()
        super.onDestroy()
    }

    private fun releaseRecognizer() {
        try { recognizer?.cancel() } catch (_: Exception) {}
        try { recognizer?.destroy() } catch (_: Exception) {}
        recognizer = null
    }
}

