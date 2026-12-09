package com.localagent.voice.stt

/**
 * Common contract for local speech-to-text recognition engines.
 * Decouples VoiceSessionManager from specific STT implementations (Sherpa-ONNX, Android SpeechRecognizer, etc.).
 */
interface SpeechRecognitionEngine {

    interface RecognitionListener {
        fun onPartialResult(text: String, confidence: Float = 0.0f)
        fun onFinalResult(text: String, confidence: Float = 1.0f)
        fun onError(errorCode: String, message: String)
    }

    val engineName: String
    val isInitialized: Boolean
    val isRecognizing: Boolean

    fun initialize(modelDirectory: String?, language: String = "en-US"): Boolean
    fun startRecognition(): Boolean
    fun stopRecognition(): Boolean
    fun acceptAudioFrame(pcmBytes: ByteArray, sampleCount: Int)
    fun reset()
    fun release()
    fun setListener(listener: RecognitionListener?)
}
