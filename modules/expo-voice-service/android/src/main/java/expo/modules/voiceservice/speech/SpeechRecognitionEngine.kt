package expo.modules.voiceservice.speech

/**
 * Universal Speech-to-Text Recognition Engine Interface (Subsystem 3).
 *
 * Decouples speech recognition from specific engine implementations (Android SpeechRecognizer,
 * Sherpa-ONNX, Whisper.cpp).
 */
interface SpeechRecognitionEngine {
    val engineId: String
    val name: String
    val supportsOffline: Boolean
    val supportsStreaming: Boolean

    data class RecognitionConfig(
        val language: String = "en-US",
        val preferOffline: Boolean = true,
        val continuous: Boolean = false,
        val sampleRate: Int = 16_000
    )

    data class RecognitionResult(
        val text: String,
        val isFinal: Boolean,
        val confidence: Float,
        val engineId: String
    )

    fun initialize(config: RecognitionConfig): Boolean
    fun startListening(
        sessionId: String,
        onPartialResult: (String) -> Unit,
        onFinalResult: (RecognitionResult) -> Unit,
        onError: (String) -> Unit
    )
    fun processAudioChunk(pcmChunk: ShortArray, length: Int)
    fun stopListening()
    fun release()
}
