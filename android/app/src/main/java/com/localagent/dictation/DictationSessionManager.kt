package com.localagent.dictation

import android.content.Context
import android.util.Log
import com.localagent.voice.AudioCaptureManager
import com.localagent.voice.stt.SherpaOnnxSttEngine
import com.localagent.voice.stt.SpeechRecognitionEngine
import com.localagent.voice.stt.SpeechRecognizerEngine
import com.localagent.voice.stt.VadEngine
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.UUID
import java.util.concurrent.atomic.AtomicReference

/**
 * DictationSessionManager — single-authority controller for the dictation lifecycle.
 *
 * Owns: audio capture, VAD silence policy, Whisper inference scheduling,
 * TranscriptionController commit/provisional logic, and event broadcasting.
 *
 * Threading model:
 * - Audio frames arrive on a high-priority native thread via [AudioCaptureManager].
 * - Whisper inference runs on [Dispatchers.Default] (CPU-bound, off main thread).
 * - State transitions and event emission happen on [Dispatchers.Main].
 * - [sessionMutex] ensures only one session runs at a time.
 *
 * Usage:
 *   val mgr = DictationSessionManager.getInstance(context, eventListener)
 *   mgr.startDictation()
 *   mgr.stopDictation()
 */
class DictationSessionManager private constructor(
    private val context: Context,
    private val onEvent: (DictationEvent) -> Unit
) {

    companion object {
        private const val TAG = "DictationSessionManager"

        @Volatile
        private var instance: DictationSessionManager? = null

        fun getInstance(context: Context, onEvent: (DictationEvent) -> Unit): DictationSessionManager {
            return instance ?: synchronized(this) {
                instance ?: DictationSessionManager(context.applicationContext, onEvent).also {
                    instance = it
                }
            }
        }
    }

    // ─── Core components ───────────────────────────────────────────────────────

    private val audioCaptureManager = AudioCaptureManager(context)
    private val audioChunkBuffer = AudioChunkBuffer()
    private val transcriptionController = TranscriptionController()
    private val vadEngine = VadEngine(
        silenceEndpointMs = 2000L,
        minSpeechDurationMs = 300L,
        onVadEventListener = object : VadEngine.VadEventListener {
            override fun onSpeechOnset() {
                Log.d(TAG, "VAD: speech onset")
            }
            override fun onSpeechEndpoint() {
                Log.d(TAG, "VAD: silence gap detected — flushing segment, keeping mic active")
                handleSilenceGap()
            }
            override fun onSpeechProbability(probability: Float, isSpeech: Boolean) {
                // Available for audio visualizer if needed
            }
        }
    )

    private var sttEngine: SpeechRecognitionEngine? = null
    private var usingSystemRecognizer = false

    // ─── Session state ─────────────────────────────────────────────────────────

    private val sessionMutex = Mutex()
    private val currentState = AtomicReference(DictationState.IDLE)
    private var sessionId: String? = null
    @Volatile
    private var isUserStopping = false

    private var sessionScope: CoroutineScope? = null
    private var inferenceJob: Job? = null

    // Audio frame listener — captured per-session so it can be removed on stop
    private var audioFrameListener: AudioCaptureManager.AudioFrameListener? = null

    // ─── Public API ────────────────────────────────────────────────────────────

    /**
     * Start a dictation session. No-op if a session is already active.
     * Must be called from an explicit user interaction (tap) on Android 14+.
     */
    fun startDictation() {
        if (currentState.get().isActive()) {
            Log.w(TAG, "startDictation: session already active, ignoring.")
            return
        }

        sessionScope = CoroutineScope(Dispatchers.Default + SupervisorJob())
        sessionScope!!.launch {
            sessionMutex.withLock {
                runCatching { doStartSession() }
                    .onFailure { e ->
                        Log.e(TAG, "Session start failed", e)
                        transitionTo(DictationState.ERROR, errorCode = "START_FAILED", errorMessage = e.message)
                        cleanupSession()
                    }
            }
        }
    }

    /**
     * Stop dictation gracefully.
     * If inference is running, waits for the current chunk to finish before finalizing.
     * Safe to call from any thread.
     */
    fun stopDictation() {
        val state = currentState.get()
        if (!state.isActive() && state != DictationState.STARTING) {
            Log.d(TAG, "stopDictation: no active session.")
            return
        }
        Log.i(TAG, "stopDictation requested from state=$state")
        isUserStopping = true
        sessionScope?.launch {
            doStopSession(reason = "user_stop")
        }
    }

    fun getCurrentState(): DictationState = currentState.get()
    fun getSessionId(): String? = sessionId

    // ─── Private session lifecycle ─────────────────────────────────────────────

    private suspend fun doStartSession() {
        transitionTo(DictationState.STARTING)
        sessionId = UUID.randomUUID().toString()
        isUserStopping = false

        transcriptionController.reset()
        TextInsertionController.getInstance(context).resetInsertionCursor()
        audioChunkBuffer.clear()
        vadEngine.reset()

        // Choose offline Sherpa-ONNX when a local model is installed; otherwise fall back
        // to Android's SpeechRecognizer (which manages its own mic stream).
        val modelDir = findWhisperModelDir()
        val sherpa = SherpaOnnxSttEngine(context)
        val lang = context.getSharedPreferences("kyvanta_dictation", 0)
            .getString("language", "en-US") ?: "en-US"

        val engine: SpeechRecognitionEngine = if (modelDir != null && sherpa.initialize(modelDir, lang)) {
            usingSystemRecognizer = false
            sherpa
        } else {
            sherpa.release()
            Log.i(TAG, "Using SpeechRecognizerEngine fallback (no local ONNX model in filesDir)")
            usingSystemRecognizer = true
            withContext(Dispatchers.Main) {
                SpeechRecognizerEngine(context).also { sr ->
                    sr.continuousDictationMode = true
                    if (!sr.initialize(null, lang)) {
                        throw IllegalStateException("No offline ONNX model and SpeechRecognizer unavailable")
                    }
                }
            }
        }
        sttEngine = engine

        engine.setListener(object : SpeechRecognitionEngine.RecognitionListener {
            override fun onPartialResult(text: String, confidence: Float) {
                handlePartialResult(text)
            }
            override fun onFinalResult(text: String, confidence: Float) {
                if (text.isNotEmpty()) {
                    handleFinalResult(text)
                }
                if (usingSystemRecognizer && isSessionActive() && !isUserStopping) {
                    Log.d(TAG, "SpeechRecognizer segment finished — restarting mic for continuous dictation")
                    sessionScope?.launch(Dispatchers.Main) {
                        delay(100)
                        if (isSessionActive() && !isUserStopping) {
                            sttEngine?.startRecognition()
                        }
                    }
                }
            }
            override fun onError(errorCode: String, message: String) {
                if (usingSystemRecognizer && isSessionActive() && !isUserStopping &&
                    (errorCode == "SR_ERROR_6" || errorCode == "SR_ERROR_7")
                ) {
                    Log.d(TAG, "SpeechRecognizer pause/gap ($errorCode) — flushing segment & restarting mic")
                    val flushed = transcriptionController.commitSegment()
                    if (flushed.isNotEmpty()) {
                        broadcastCommit(flushed)
                    }
                    sessionScope?.launch(Dispatchers.Main) {
                        delay(150)
                        if (isSessionActive() && !isUserStopping) {
                            sttEngine?.startRecognition()
                        }
                    }
                    return
                }
                Log.e(TAG, "STT error: $errorCode — $message")
                transitionTo(DictationState.ERROR, errorCode = errorCode, errorMessage = message)
                sessionScope?.launch {
                    delay(1_500)
                    cleanupSession()
                    transitionTo(DictationState.IDLE)
                }
            }
        })

        if (usingSystemRecognizer) {
            withContext(Dispatchers.Main) {
                engine.startRecognition()
            }
        } else {
            engine.startRecognition()
        }

        if (!usingSystemRecognizer) {
            // Register audio frame listener — connects AudioCaptureManager to buffer + VAD
            val listener = AudioCaptureManager.AudioFrameListener { pcmBytes, sampleCount ->
                audioChunkBuffer.addFrame(pcmBytes)
                vadEngine.processFrame(pcmBytes, sampleCount)
            }
            audioFrameListener = listener
            audioCaptureManager.addFrameListener(listener)

            val captureStarted = audioCaptureManager.startCapture()
            if (!captureStarted) {
                throw IllegalStateException("AudioRecord failed to start — check RECORD_AUDIO permission")
            }

            // Start the inference pump coroutine for chunk-based Sherpa-ONNX decoding
            inferenceJob = sessionScope?.launch {
                runInferencePump()
            }
        }

        transitionTo(DictationState.RECORDING)
        Log.i(TAG, "Dictation session started: $sessionId (systemSR=$usingSystemRecognizer)")
    }

    /**
     * Continuously drains the audio buffer and submits chunks for Sherpa-ONNX inference.
     */
    private suspend fun runInferencePump() {
        val sherpa = sttEngine as? SherpaOnnxSttEngine ?: return
        while (isSessionActive()) {
            if (audioChunkBuffer.hasChunkAvailable()) {
                val chunk = audioChunkBuffer.drainChunk()
                if (chunk != null) {
                    transitionTo(DictationState.PROCESSING)
                    runCatching {
                        val text = sherpa.transcribeChunk(chunk)
                        if (text.isNotEmpty()) {
                            handlePartialResult(text)
                        } else {
                            val flushed = transcriptionController.commitSegment()
                            if (flushed.isNotEmpty()) {
                                broadcastCommit(flushed)
                            }
                        }
                    }.onFailure { e ->
                        Log.e(TAG, "Inference error on chunk", e)
                    }
                    if (currentState.get() == DictationState.PROCESSING) {
                        transitionTo(DictationState.RECORDING)
                    }
                }
            } else {
                delay(50)
            }
        }
        Log.d(TAG, "Inference pump exited")
    }

    private suspend fun doStopSession(reason: String) {
        val state = currentState.get()
        if (state == DictationState.IDLE || state == DictationState.COMPLETED) return

        isUserStopping = true
        Log.i(TAG, "Stopping dictation session ($reason) from state=$state")
        transitionTo(DictationState.FINALIZING)

        // Stop audio capture immediately
        audioCaptureManager.apply {
            audioFrameListener?.let { removeFrameListener(it) }
            audioFrameListener = null
            stopCapture()
        }

        // Cancel ongoing inference pump
        inferenceJob?.cancelAndJoin()

        // Process any remaining audio
        val finalChunk = audioChunkBuffer.drainFinal()
        if (finalChunk != null && !usingSystemRecognizer) {
            Log.d(TAG, "Processing final audio chunk (${finalChunk.size} samples)")
            val sherpa = sttEngine as? SherpaOnnxSttEngine
            val finalTranscript = sherpa?.transcribeChunk(finalChunk).orEmpty()
            if (finalTranscript.isNotEmpty()) {
                handlePartialResult(finalTranscript)
            }
        }

        // Stop STT engine — triggers onFinalResult via listener
        sttEngine?.stopRecognition()

        transitionTo(DictationState.COMMITTING)

        // Flush remaining provisional text
        val finalText = transcriptionController.finalize()
        if (finalText.isNotEmpty()) {
            broadcastCommit(finalText)
        }
        TextInsertionController.getInstance(context).notifyClipboardSessionComplete()

        transitionTo(DictationState.COMPLETED)

        delay(1_500) // brief display of COMPLETED state before returning to IDLE
        cleanupSession()
        transitionTo(DictationState.IDLE)
    }

    private fun handleSilenceGap() {
        if (currentState.get() == DictationState.RECORDING) {
            Log.d(TAG, "VAD silence gap — flushing current segment and keeping mic active")
            val flushed = transcriptionController.commitSegment()
            if (flushed.isNotEmpty()) {
                broadcastCommit(flushed)
            }
            vadEngine.reset()
        }
    }

    private fun handlePartialResult(text: String) {
        val delta = transcriptionController.onInferenceResult(text) ?: return
        val event = DictationEvent(
            state = currentState.get(),
            provisional = delta.updatedProvisional,
            committed = transcriptionController.getCommittedText()
        )
        broadcastEvent(event)

        // Insert newly committed words into target field
        if (delta.newlyCommittedWords.isNotEmpty()) {
            broadcastCommit(delta.newlyCommittedWords)
        }
    }

    private fun handleFinalResult(text: String) {
        val delta = transcriptionController.onInferenceResult(text)
        if (delta?.newlyCommittedWords?.isNotEmpty() == true) {
            broadcastCommit(delta.newlyCommittedWords)
        }
        val flushed = transcriptionController.commitSegment()
        if (flushed.isNotEmpty()) {
            broadcastCommit(flushed)
        }
    }

    private fun transitionTo(
        state: DictationState,
        errorCode: String? = null,
        errorMessage: String? = null
    ) {
        val previous = currentState.getAndSet(state)
        Log.i(TAG, "State: $previous → $state")
        val event = DictationEvent(
            state = state,
            provisional = transcriptionController.getProvisionalText(),
            committed = transcriptionController.getCommittedText(),
            errorCode = errorCode,
            errorMessage = errorMessage
        )
        // Always update the floating overlay directly regardless of which caller initialized getInstance()
        FloatingOverlayService.getInstance(context).updateState(state)
        broadcastEvent(event)
    }

    private fun broadcastEvent(event: DictationEvent) {
        // Dispatch to main thread for React Native bridge
        CoroutineScope(Dispatchers.Main).launch {
            runCatching { onEvent(event) }
        }
    }

    private fun broadcastCommit(text: String) {
        // TextInsertionController will pick this up via the same event channel
        // using a dedicated COMMIT event (see DictationNativeModule)
        val commitEvent = DictationEvent(
            state = currentState.get(),
            provisional = transcriptionController.getProvisionalText(),
            committed = transcriptionController.getCommittedText()
        )
        // Post commit to insertion controller (injected via DictationNativeModule)
        TextInsertionController.getInstance(context).insertText(text)
        broadcastEvent(commitEvent)
    }

    private fun cleanupSession() {
        runCatching {
            context.stopService(android.content.Intent(context, DictationForegroundService::class.java))
        }
        val engineToRelease = sttEngine
        val wasSystemSr = usingSystemRecognizer
        usingSystemRecognizer = false
        sttEngine = null
        if (engineToRelease != null) {
            if (wasSystemSr) {
                CoroutineScope(Dispatchers.Main).launch {
                    runCatching { engineToRelease.release() }
                }
            } else {
                runCatching { engineToRelease.release() }
            }
        }
        audioChunkBuffer.clear()
        transcriptionController.reset()
        vadEngine.reset()
        sessionId = null
        sessionScope?.cancel()
        sessionScope = null
        Log.i(TAG, "Session cleanup complete")
    }

    private fun isSessionActive(): Boolean {
        return currentState.get().isActive()
    }

    private fun findWhisperModelDir(): String? {
        // Check app-private storage:
        // 1. Dedicated whisper dir: filesDir/whisper
        // 2. SpeechModelStorage dir: filesDir/speech-models/<modelId>/<version>
        // 3. Legacy models dir: filesDir/models
        val candidates = listOf(
            context.filesDir.resolve("whisper"),
            context.filesDir.resolve("speech-models"),
            context.filesDir.resolve("speech_models"),
            context.filesDir.resolve("models")
        )
        for (root in candidates) {
            if (!root.exists()) continue
            val modelFile = root.walkTopDown().firstOrNull { file ->
                file.isFile && file.name.endsWith(".onnx")
            }
            if (modelFile?.parentFile != null) {
                Log.i(TAG, "Found STT model directory: ${modelFile.parentFile!!.absolutePath}")
                return modelFile.parentFile!!.absolutePath
            }
        }
        Log.w(TAG, "No Whisper/STT model found under ${context.filesDir.absolutePath}")
        return null
    }
}
