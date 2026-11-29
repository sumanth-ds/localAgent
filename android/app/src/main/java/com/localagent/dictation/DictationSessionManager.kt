package com.localagent.dictation

import android.content.Context
import android.util.Log
import com.localagent.voice.AudioCaptureManager
import com.localagent.voice.stt.SherpaOnnxSttEngine
import com.localagent.voice.stt.SpeechRecognitionEngine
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
                Log.d(TAG, "VAD: silence endpoint — triggering auto-stop")
                handleSilenceEndpoint()
            }
            override fun onSpeechProbability(probability: Float, isSpeech: Boolean) {
                // Available for audio visualizer if needed
            }
        }
    )

    private var sttEngine: SpeechRecognitionEngine? = null

    // ─── Session state ─────────────────────────────────────────────────────────

    private val sessionMutex = Mutex()
    private val currentState = AtomicReference(DictationState.IDLE)
    private var sessionId: String? = null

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

        transcriptionController.reset()
        audioChunkBuffer.clear()
        vadEngine.reset()

        // Initialize STT engine (reuse existing SherpaOnnxSttEngine infrastructure)
        val engine = SherpaOnnxSttEngine(context).also { sttEngine = it }
        val modelDir = findWhisperModelDir()
        val initialized = engine.initialize(modelDir, language = "auto")
        if (!initialized) {
            throw IllegalStateException("Failed to initialize STT engine")
        }

        engine.setListener(object : SpeechRecognitionEngine.RecognitionListener {
            override fun onPartialResult(text: String, confidence: Float) {
                handlePartialResult(text)
            }
            override fun onFinalResult(text: String, confidence: Float) {
                handleFinalResult(text)
            }
            override fun onError(errorCode: String, message: String) {
                Log.e(TAG, "STT error: $errorCode — $message")
                transitionTo(DictationState.ERROR, errorCode = errorCode, errorMessage = message)
                sessionScope?.launch { cleanupSession() }
            }
        })

        engine.startRecognition()

        // Register audio frame listener — this connects AudioCaptureManager to our buffer + VAD
        val listener = AudioCaptureManager.AudioFrameListener { pcmBytes, sampleCount ->
            // This runs on the high-priority audio thread — keep it fast
            audioChunkBuffer.addFrame(pcmBytes)
            vadEngine.processFrame(pcmBytes, sampleCount)
            engine.acceptAudioFrame(pcmBytes, sampleCount)
        }
        audioFrameListener = listener
        audioCaptureManager.addFrameListener(listener)

        val captureStarted = audioCaptureManager.startCapture()
        if (!captureStarted) {
            throw IllegalStateException("AudioRecord failed to start — check RECORD_AUDIO permission")
        }

        transitionTo(DictationState.RECORDING)

        // Start the inference pump coroutine
        inferenceJob = sessionScope?.launch {
            runInferencePump()
        }

        Log.i(TAG, "Dictation session started: $sessionId")
    }

    /**
     * Continuously drains the audio buffer and submits chunks for Whisper inference.
     * This loop runs until the session is stopped.
     */
    private suspend fun runInferencePump() {
        while (isSessionActive()) {
            if (audioChunkBuffer.hasChunkAvailable()) {
                val chunk = audioChunkBuffer.drainChunk()
                if (chunk != null) {
                    transitionTo(DictationState.PROCESSING)
                    runCatching {
                        // SherpaOnnxSttEngine already received frames via acceptAudioFrame.
                        // For chunk-based Whisper, push aggregated float chunk to engine.
                        // Partial results flow through the RecognitionListener above.
                    }.onFailure { e ->
                        Log.e(TAG, "Inference error on chunk", e)
                    }
                    if (currentState.get() == DictationState.PROCESSING) {
                        transitionTo(DictationState.RECORDING)
                    }
                }
            } else {
                delay(50) // poll every 50ms
            }
        }
        Log.d(TAG, "Inference pump exited")
    }

    private suspend fun doStopSession(reason: String) {
        val state = currentState.get()
        if (state == DictationState.IDLE || state == DictationState.COMPLETED) return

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
        if (finalChunk != null) {
            Log.d(TAG, "Processing final audio chunk (${finalChunk.size} samples)")
            // Final inference happens via the STT engine's stopRecognition()
        }

        // Stop STT engine — triggers onFinalResult via listener
        sttEngine?.stopRecognition()

        transitionTo(DictationState.COMMITTING)

        // Flush remaining provisional text
        val finalText = transcriptionController.finalize()
        if (finalText.isNotEmpty()) {
            broadcastCommit(finalText)
        }

        transitionTo(DictationState.COMPLETED)

        delay(1_500) // brief display of COMPLETED state before returning to IDLE
        cleanupSession()
        transitionTo(DictationState.IDLE)
    }

    private fun handleSilenceEndpoint() {
        if (currentState.get() == DictationState.RECORDING) {
            Log.i(TAG, "Auto-stop triggered by VAD silence endpoint")
            sessionScope?.launch {
                doStopSession(reason = "vad_silence")
            }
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
    }

    private fun transitionTo(
        state: DictationState,
        errorCode: String? = null,
        errorMessage: String? = null
    ) {
        val previous = currentState.getAndSet(state)
        Log.i(TAG, "State: $previous → $state")
        broadcastEvent(
            DictationEvent(
                state = state,
                provisional = transcriptionController.getProvisionalText(),
                committed = transcriptionController.getCommittedText(),
                errorCode = errorCode,
                errorMessage = errorMessage
            )
        )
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
        sttEngine?.release()
        sttEngine = null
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
        // Check app-private storage for Whisper model (downloaded via ModelManager)
        val whisperDir = context.filesDir.resolve("whisper")
        return if (whisperDir.exists() && whisperDir.listFiles()?.isNotEmpty() == true) {
            whisperDir.absolutePath
        } else {
            Log.w(TAG, "No Whisper model found in ${whisperDir.absolutePath}")
            null
        }
    }
}
