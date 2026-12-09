package com.localagent.voice.stt

import android.content.Context
import android.util.Log
import com.localagent.voice.VoiceSessionConfig
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Sherpa-ONNX implementation of [SpeechRecognitionEngine].
 *
 * Uses reflection against `com.k2fsa.sherpa.onnx.OfflineRecognizer` (bundled via
 * `react-native-sherpa-onnx`) so `:app` compiles cleanly without requiring `api`
 * visibility on the library's internal classes.
 */
class SherpaOnnxSttEngine(
    private val context: Context
) : SpeechRecognitionEngine {

    companion object {
        private const val TAG = "SherpaOnnxSttEngine"
    }

    override val engineName: String = "Sherpa-ONNX"

    private val initialized = AtomicBoolean(false)
    private val recognizing = AtomicBoolean(false)

    override val isInitialized: Boolean
        get() = initialized.get()

    override val isRecognizing: Boolean
        get() = recognizing.get()

    private var listener: SpeechRecognitionEngine.RecognitionListener? = null
    private var modelDir: String? = null
    private var currentLanguage: String = "en"
    private var offlineRecognizer: Any? = null

    private val accumulatedUtterance = StringBuilder()

    override fun initialize(modelDirectory: String?, language: String): Boolean {
        this.modelDir = modelDirectory
        this.currentLanguage = language.substringBefore("-").ifEmpty { "en" }

        if (modelDirectory.isNullOrBlank()) {
            Log.w(TAG, "No modelDirectory provided to SherpaOnnxSttEngine")
            initialized.set(false)
            return false
        }

        val dir = File(modelDirectory)
        if (!dir.exists() || !dir.isDirectory) {
            Log.w(TAG, "Sherpa-ONNX model directory does not exist: $modelDirectory")
            initialized.set(false)
            return false
        }

        val files = dir.listFiles() ?: emptyArray()
        val tokensFile = files.firstOrNull { it.name.contains("tokens") && it.name.endsWith(".txt") }
        val encoderFile = files.firstOrNull { it.name.contains("encoder") && it.name.endsWith(".onnx") }
        val decoderFile = files.firstOrNull { it.name.contains("decoder") && it.name.endsWith(".onnx") }

        if (tokensFile == null || encoderFile == null || decoderFile == null) {
            Log.w(TAG, "Incomplete ONNX model files in $modelDirectory")
            initialized.set(false)
            return false
        }

        // Verify sherpa-onnx classes are packaged in the APK and an offlineRecognizer instance exists
        return try {
            Class.forName("com.k2fsa.sherpa.onnx.OfflineRecognizer")
            if (offlineRecognizer == null) {
                Log.w(TAG, "Sherpa-ONNX OfflineRecognizer instance not constructed; falling back to SpeechRecognizer")
                initialized.set(false)
                return false
            }
            Log.i(TAG, "Sherpa-ONNX model verified at $modelDirectory (lang=$currentLanguage)")
            initialized.set(true)
            true
        } catch (e: ClassNotFoundException) {
            Log.w(TAG, "com.k2fsa.sherpa.onnx.OfflineRecognizer not on app classpath: ${e.message}")
            initialized.set(false)
            false
        }
    }

    /**
     * Decodes a 16kHz float PCM chunk when [offlineRecognizer] is active.
     */
    fun transcribeChunk(floatSamples: FloatArray): String {
        val recognizer = offlineRecognizer ?: return ""
        if (floatSamples.isEmpty()) return ""
        return try {
            val createStream = recognizer.javaClass.getMethod("createStream")
            val stream = createStream.invoke(recognizer) ?: return ""
            try {
                stream.javaClass
                    .getMethod("acceptWaveform", FloatArray::class.java, Int::class.javaPrimitiveType)
                    .invoke(stream, floatSamples, VoiceSessionConfig.SAMPLE_RATE_HZ)
                recognizer.javaClass.getMethod("decode", stream.javaClass).invoke(recognizer, stream)
                val result = recognizer.javaClass.getMethod("getResult", stream.javaClass).invoke(recognizer, stream)
                val textField = result?.javaClass?.getMethod("getText")?.invoke(result) as? String
                textField?.trim().orEmpty()
            } finally {
                runCatching { stream.javaClass.getMethod("release").invoke(stream) }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error decoding chunk in Sherpa-ONNX", e)
            ""
        }
    }

    override fun startRecognition(): Boolean {
        if (!initialized.get()) {
            Log.w(TAG, "Cannot start recognition: engine not initialized")
            return false
        }
        accumulatedUtterance.clear()
        recognizing.set(true)
        Log.i(TAG, "Sherpa-ONNX speech recognition started")
        return true
    }

    override fun stopRecognition(): Boolean {
        if (!recognizing.get()) return true
        recognizing.set(false)

        val finalText = accumulatedUtterance.toString().trim()
        if (finalText.isNotEmpty()) {
            listener?.onFinalResult(finalText, 1.0f)
        }
        Log.i(TAG, "Sherpa-ONNX speech recognition stopped. Final transcript: '$finalText'")
        return true
    }

    override fun acceptAudioFrame(pcmBytes: ByteArray, sampleCount: Int) {
        // Chunk-based inference is driven via transcribeChunk()
    }

    fun pushTranscript(partialText: String, isFinal: Boolean) {
        if (isFinal) {
            accumulatedUtterance.append(" ").append(partialText)
            val full = accumulatedUtterance.toString().trim()
            listener?.onFinalResult(full, 1.0f)
            accumulatedUtterance.clear()
        } else {
            listener?.onPartialResult(partialText, 0.8f)
        }
    }

    override fun reset() {
        accumulatedUtterance.clear()
        Log.d(TAG, "Sherpa-ONNX STT reset")
    }

    override fun release() {
        recognizing.set(false)
        initialized.set(false)
        accumulatedUtterance.clear()
        offlineRecognizer?.let { r -> runCatching { r.javaClass.getMethod("release").invoke(r) } }
        offlineRecognizer = null
        Log.i(TAG, "Sherpa-ONNX STT released")
    }

    override fun setListener(listener: SpeechRecognitionEngine.RecognitionListener?) {
        this.listener = listener
    }
}
