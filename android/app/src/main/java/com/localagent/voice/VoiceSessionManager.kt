package com.localagent.voice

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.localagent.voice.llm.GenerationController
import com.localagent.voice.llm.LiteRtLlmEngine
import com.localagent.voice.llm.LocalLlmEngine
import com.localagent.voice.stt.SherpaOnnxSttEngine
import com.localagent.voice.stt.SpeechRecognitionEngine
import com.localagent.voice.stt.SpeechRecognizerEngine
import com.localagent.voice.stt.VadEngine
import com.localagent.voice.tts.AndroidSystemTtsEngine
import com.localagent.voice.tts.LocalTtsEngine
import com.localagent.voice.tts.SentenceChunker
import com.localagent.voice.conversation.ConversationManager
import com.localagent.voice.conversation.InputSource
import com.localagent.voice.tts.SherpaOnnxTtsEngine
import com.localagent.voice.tts.TtsPlaybackQueue
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Authoritative Native Voice Session Coordinator.
 *
 * Implements the single coordinator architecture:
 * Owns the microphone (AudioCaptureManager), audio playback (AudioPlaybackManager),
 * speech activity detection (VadEngine), offline speech recognition (SherpaOnnxSttEngine),
 * on-device LLM generation (LiteRtLlmEngine), local speech synthesis (SherpaOnnxTtsEngine),
 * and the central VoiceStateMachine.
 */
class VoiceSessionManager(
    private val context: Context,
    private val onNativeEventCallback: ((eventName: String, payload: Map<String, Any?>) -> Unit)? = null
) : AudioPlaybackManager.PlaybackStateListener,
    AudioFocusManager.FocusChangeListener,
    VadEngine.VadEventListener,
    SpeechRecognitionEngine.RecognitionListener,
    GenerationController.GenerationListener {

    companion object {
        private const val TAG = "VoiceSessionManager"
        private var instance: VoiceSessionManager? = null

        @Synchronized
        fun getInstance(
            context: Context,
            callback: ((String, Map<String, Any?>) -> Unit)? = null
        ): VoiceSessionManager {
            return instance ?: VoiceSessionManager(context.applicationContext, callback).also {
                instance = it
            }
        }
    }

    data class TranscriptEvent(
        val sessionId: String,
        val text: String,
        val isFinal: Boolean,
        val generationId: Long
    )

    data class ResponseEvent(
        val sessionId: String,
        val responseText: String,
        val isFinal: Boolean,
        val generationId: Long
    )

    data class SessionSnapshot(
        val sessionId: String?,
        val state: String,
        val generationId: Long,
        val isRecording: Boolean,
        val isPlaying: Boolean
    )

    // Audio and lifecycle subsystems
    val stateMachine = VoiceStateMachine { from, to, event ->
        handleStateTransition(from, to, event)
    }
    val audioCaptureManager = AudioCaptureManager(context)
    val audioPlaybackManager = AudioPlaybackManager(
        sampleRate = VoiceSessionConfig.SAMPLE_RATE_HZ,
        onPlaybackStateListener = this
    )
    val audioFocusManager = AudioFocusManager(context, this)

    private val sessionScope = CoroutineScope(Dispatchers.Default + SupervisorJob())
    private val mainHandler = Handler(Looper.getMainLooper())

    // AI Engines
    val vadEngine = VadEngine(
        speechOnsetConsecutiveFrames = 3,
        silenceEndpointMs = 220L,
        onVadEventListener = this
    )
    val sttEngine: SpeechRecognitionEngine = SpeechRecognizerEngine(context).apply {
        setListener(this@VoiceSessionManager)
    }
    val llmEngine: LocalLlmEngine = LiteRtLlmEngine(context)
    val generationController = GenerationController(llmEngine, sessionScope)
    val ttsEngine: LocalTtsEngine = AndroidSystemTtsEngine(context)
    val ttsPlaybackQueue = TtsPlaybackQueue(ttsEngine, audioPlaybackManager, sessionScope)
    val sentenceChunker = SentenceChunker()
    val conversationManager: ConversationManager = ConversationManager.getInstance(context)

    private var activeSessionId: String? = null
    private var currentTurnId: String? = null
    private val spokenPhrasesBuffer = StringBuilder()
    private val generationCounter = AtomicLong(100L)
    private var activeGenerationJob: Job? = null
    private val isBargeInActive = AtomicBoolean(false)

    private val _transcriptFlow = MutableSharedFlow<TranscriptEvent>(extraBufferCapacity = 64)
    private val _responseFlow = MutableSharedFlow<ResponseEvent>(extraBufferCapacity = 64)

    init {
        // Wire audio capture frame dispatch directly to VAD and STT
        audioCaptureManager.addFrameListener { pcmBytes, sampleCount ->
            onIncomingAudioFrame(pcmBytes, sampleCount)
        }
    }

    fun observeState(): StateFlow<VoiceStateMachine.VoiceState> = stateMachine.stateFlow
    fun observeTranscript(): Flow<TranscriptEvent> = _transcriptFlow.asSharedFlow()
    fun observeResponse(): Flow<ResponseEvent> = _responseFlow.asSharedFlow()

    fun getSnapshot(): SessionSnapshot {
        return SessionSnapshot(
            sessionId = activeSessionId,
            state = stateMachine.currentState.name.name,
            generationId = generationCounter.get(),
            isRecording = audioCaptureManager.isRecording(),
            isPlaying = audioPlaybackManager.isCurrentlyPlaying()
        )
    }

    /**
     * Starts a new authoritative voice session.
     * Initializes audio focus, playback, capture, and offline AI engines.
     */
    @Synchronized
    fun startSession(): Boolean {
        val current = stateMachine.currentState
        if (current !is VoiceStateMachine.VoiceState.Idle && current !is VoiceStateMachine.VoiceState.Error) {
            Log.w(TAG, "Cannot start session: already in state ${current.name}")
            return false
        }

        val sessionId = "session-${UUID.randomUUID().toString().substring(0, 8)}"
        activeSessionId = sessionId
        val generationId = generationCounter.incrementAndGet()
        audioPlaybackManager.setActiveGenerationId(generationId)
        ttsPlaybackQueue.setActiveGenerationId(generationId)

        val transitionedToStarting = stateMachine.transition(VoiceStateMachine.VoiceEvent.StartVoiceSession(sessionId))
        if (!transitionedToStarting) {
            Log.e(TAG, "Failed transition to STARTING")
            return false
        }

        // Initialize STT & TTS engines
        sttEngine.initialize(modelDirectory = null, language = "en-US")
        ttsEngine.initialize(modelDirectory = null, language = "en-US")

        // Request audio focus
        if (!audioFocusManager.requestFocus()) {
            Log.e(TAG, "Failed to acquire audio focus")
            stateMachine.transition(VoiceStateMachine.VoiceEvent.InitializationFailure("Audio focus denied"))
            return false
        }

        // Initialize audio playback
        if (!audioPlaybackManager.start()) {
            Log.e(TAG, "Failed to start AudioPlaybackManager")
            stateMachine.transition(VoiceStateMachine.VoiceEvent.InitializationFailure("Playback hardware error"))
            audioFocusManager.abandonFocus()
            return false
        }

        // Start continuous microphone capture
        if (!audioCaptureManager.startCapture()) {
            Log.e(TAG, "Failed to start AudioCaptureManager")
            stateMachine.transition(VoiceStateMachine.VoiceEvent.InitializationFailure("Microphone capture error"))
            audioPlaybackManager.stop()
            audioFocusManager.abandonFocus()
            return false
        }

        // Audio pipeline is ready -> Transition to LISTENING
        val ready = stateMachine.transition(VoiceStateMachine.VoiceEvent.AudioReady)
        if (ready) {
            sttEngine.startRecognition()
            emitNativeEvent("onSessionStarted", mapOf(
                "sessionId" to sessionId,
                "generationId" to generationId
            ))
        }
        return ready
    }

    /**
     * Manually stops the voice session and releases all audio and focus resources.
     */
    @Synchronized
    fun stopSession(reason: String = "User requested stop") {
        Log.i(TAG, "Stopping voice session: $reason")

        // Scrub and save interrupted turn if active
        currentTurnId?.let { turnId ->
            val convId = activeSessionId ?: "default_voice_session"
            val spoken = spokenPhrasesBuffer.toString().trim()
            if (spoken.isNotEmpty()) {
                conversationManager.interruptTurn(turnId, convId, spoken)
            }
            currentTurnId = null
            spokenPhrasesBuffer.clear()
        }

        generationController.cancelGeneration(reason = reason)
        ttsPlaybackQueue.cancel()
        sentenceChunker.reset()
        vadEngine.reset()
        sttEngine.stopRecognition()

        stateMachine.transition(VoiceStateMachine.VoiceEvent.StopRequested)

        audioPlaybackManager.stopImmediate()
        audioPlaybackManager.stop()
        audioCaptureManager.stopCapture()
        audioFocusManager.abandonFocus()

        stateMachine.transition(VoiceStateMachine.VoiceEvent.ResourcesReleased)

        emitNativeEvent("onSessionStopped", mapOf(
            "sessionId" to (activeSessionId ?: ""),
            "reason" to reason
        ))
        activeSessionId = null
    }

    /**
     * Called when the user initiates speech onset while the assistant is speaking or thinking.
     * Executes the strict interruption flow:
     * 1. Stop audio playback immediately (< 200 ms).
     * 2. Clear buffered TTS audio and reset sentence chunker.
     * 3. Cancel the current LLM generation job.
     * 4. Invalidate the generation ID.
     * 5. Keep the microphone capturing without dropping frames.
     * 6. Transition state machine through INTERRUPTED -> LISTENING.
     */
    @Synchronized
    fun interrupt(reason: String = "User speech onset detected") {
        val current = stateMachine.currentState
        if (current !is VoiceStateMachine.VoiceState.Speaking && current !is VoiceStateMachine.VoiceState.Thinking) {
            Log.d(TAG, "Interrupt ignored: not in Speaking or Thinking state (${current.name})")
            return
        }

        Log.i(TAG, "Executing barge-in interruption from ${current.name}: $reason")
        isBargeInActive.set(true)

        // Interrupted turn scrubber: commit ONLY text actually spoken so far
        currentTurnId?.let { turnId ->
            val convId = activeSessionId ?: "default_voice_session"
            val spoken = spokenPhrasesBuffer.toString().trim()
            conversationManager.interruptTurn(turnId, convId, spoken)
            currentTurnId = null
            spokenPhrasesBuffer.clear()
        }

        val interruptedGen = generationCounter.get()

        // 1. Cancel in-flight LLM generation and TTS synthesis queue
        generationController.cancelGeneration(interruptedGen, reason)
        ttsPlaybackQueue.cancel(interruptedGen)
        sentenceChunker.reset()

        // 2. Stop audio playback immediately & flush AudioTrack
        audioPlaybackManager.stopImmediate(interruptedGen)

        // 3. Increment generation ID so all late-arriving chunks/tokens are discarded
        val newGen = generationCounter.incrementAndGet()
        audioPlaybackManager.setActiveGenerationId(newGen)
        ttsPlaybackQueue.setActiveGenerationId(newGen)

        // 4. Transition to INTERRUPTED state
        stateMachine.transition(VoiceStateMachine.VoiceEvent.UserStartsSpeaking)

        emitNativeEvent("onInterrupted", mapOf(
            "sessionId" to (activeSessionId ?: ""),
            "interruptedGenerationId" to interruptedGen,
            "newGenerationId" to newGen,
            "reason" to reason
        ))

        // 5. Reset STT recognizer to capture the new utterance
        sttEngine.reset()
        sttEngine.startRecognition()

        // 6. Transition to LISTENING so the agent captures the new utterance
        stateMachine.transition(VoiceStateMachine.VoiceEvent.CancellationCompleted)
        isBargeInActive.set(false)
    }

    /**
     * Submits a recognized final transcript to trigger the THINKING -> SPEAKING flow.
     */
    @Synchronized
    fun onFinalTranscriptReceived(transcript: String) {
        val current = stateMachine.currentState
        if (current !is VoiceStateMachine.VoiceState.Listening && current !is VoiceStateMachine.VoiceState.Interrupted) {
            Log.w(TAG, "Transcript ignored: invalid state ${current.name}")
            return
        }

        val genId = generationCounter.get()
        Log.i(TAG, "Final transcript received for gen $genId: $transcript")

        _transcriptFlow.tryEmit(TranscriptEvent(
            sessionId = activeSessionId ?: "",
            text = transcript,
            isFinal = true,
            generationId = genId
        ))

        emitNativeEvent("onTranscription", mapOf(
            "sessionId" to (activeSessionId ?: ""),
            "text" to transcript,
            "isFinal" to true,
            "generationId" to genId
        ))

        val conversationId = activeSessionId ?: "default_voice_session"

        // 1. Natural Conversation Intelligence: resolve ordinals, follow-ups, and context
        val resolution = conversationManager.resolveContext(conversationId, transcript)
        val resolvedPrompt = resolution.resolvedUtterance

        // 2. Start turn in conversation manager (persisting to encrypted database)
        val turn = conversationManager.startTurn(conversationId, transcript, InputSource.VOICE_MIC)
        currentTurnId = turn.id
        spokenPhrasesBuffer.clear()

        // 3. Build bounded context
        val contextPayload = conversationManager.buildContext(conversationId, resolvedPrompt)

        // Transition LISTENING -> THINKING
        val thinking = stateMachine.transition(VoiceStateMachine.VoiceEvent.FinalTranscript(transcript, genId))
        if (thinking) {
            sentenceChunker.reset()
            // Start streaming generation with LLM using bounded context
            generationController.startGeneration(contextPayload.fullPrompt, genId, this)
        }
    }

    /**
     * Submits a response text from the UI or orchestrator to synthesize and play out.
     */
    fun onResponseAvailable(responseText: String) {
        val genId = generationCounter.get()
        dispatchPhraseToTts(responseText, genId, isLast = true)
    }

    /**
     * Submits partial transcripts for live UI feedback without triggering state transition.
     */
    fun onPartialTranscriptReceived(partialText: String) {
        val genId = generationCounter.get()
        _transcriptFlow.tryEmit(TranscriptEvent(
            sessionId = activeSessionId ?: "",
            text = partialText,
            isFinal = false,
            generationId = genId
        ))

        emitNativeEvent("onPartialTranscript", mapOf(
            "sessionId" to (activeSessionId ?: ""),
            "text" to partialText,
            "generationId" to genId
        ))
    }

    /**
     * Internal raw audio frame listener.
     * Evaluates VAD for speech onset / endpoint and feeds STT during listening.
     */
    private fun onIncomingAudioFrame(pcmBytes: ByteArray, sampleCount: Int) {
        // Continuous VAD processing
        vadEngine.processFrame(pcmBytes, sampleCount)

        // Feed STT stream during LISTENING
        if (stateMachine.currentState is VoiceStateMachine.VoiceState.Listening) {
            sttEngine.acceptAudioFrame(pcmBytes, sampleCount)
        }
    }

    // --- VadEngine.VadEventListener Callbacks ---

    override fun onSpeechOnset() {
        // Barge-in trigger: If the user starts speaking while assistant is THINKING or SPEAKING
        val current = stateMachine.currentState
        if (current is VoiceStateMachine.VoiceState.Speaking || current is VoiceStateMachine.VoiceState.Thinking) {
            Log.i(TAG, "VAD speech onset confirmed during ${current.name}! Triggering instant barge-in.")
            interrupt("VAD speech onset detected")
        }
    }

    override fun onSpeechEndpoint() {
        // When user stops speaking during LISTENING, finalize recognition
        if (stateMachine.currentState is VoiceStateMachine.VoiceState.Listening) {
            Log.i(TAG, "VAD speech endpoint reached: requesting final STT result")
            sttEngine.stopRecognition()
        }
    }

    override fun onSpeechProbability(probability: Float, isSpeech: Boolean) {
        // Can optionally emit for UI audio orb pulse
    }

    // --- SpeechRecognitionEngine.RecognitionListener Callbacks ---

    override fun onPartialResult(text: String, confidence: Float) {
        onPartialTranscriptReceived(text)
    }

    override fun onFinalResult(text: String, confidence: Float) {
        onFinalTranscriptReceived(text)
    }

    override fun onError(errorCode: String, message: String) {
        Log.e(TAG, "STT error: $errorCode - $message")
        stateMachine.transition(VoiceStateMachine.VoiceEvent.ModelFailure(message))
    }

    // --- GenerationController.GenerationListener Callbacks ---

    override fun onTokenReceived(generationId: Long, token: String) {
        if (generationId != generationCounter.get()) return

        val phrases = sentenceChunker.appendToken(token)
        for (phrase in phrases) {
            dispatchPhraseToTts(phrase, generationId, isLast = false)
        }
    }

    override fun onGenerationCompleted(generationId: Long, fullResponse: String) {
        if (generationId != generationCounter.get()) return

        // Flush remaining text from sentence chunker
        val lastPhrase = sentenceChunker.flush()
        if (lastPhrase != null) {
            dispatchPhraseToTts(lastPhrase, generationId, isLast = true)
        } else {
            // Signal empty last chunk if no remaining text
            audioPlaybackManager.enqueueChunk(
                AudioPlaybackManager.AudioChunk(generationId, ByteArray(0), isLastChunk = true)
            )
        }

        _responseFlow.tryEmit(ResponseEvent(
            sessionId = activeSessionId ?: "",
            responseText = fullResponse,
            isFinal = true,
            generationId = generationId
        ))
    }

    private fun dispatchPhraseToTts(phrase: String, generationId: Long, isLast: Boolean) {
        // Track spoken phrases for interrupted turn scrubbing
        spokenPhrasesBuffer.append(phrase).append(" ")

        // If still in THINKING, transition to SPEAKING
        if (stateMachine.currentState is VoiceStateMachine.VoiceState.Thinking) {
            stateMachine.transition(VoiceStateMachine.VoiceEvent.ResponseAvailable(phrase))
        }

        ttsPlaybackQueue.enqueuePhrase(phrase, generationId, isLastPhrase = isLast)
    }

    override fun onGenerationCancelled(generationId: Long) {
        Log.i(TAG, "Generation cancelled for gen $generationId")
    }

    override fun onGenerationError(generationId: Long, error: String) {
        Log.e(TAG, "Generation error for gen $generationId: $error")
        stateMachine.transition(VoiceStateMachine.VoiceEvent.ModelFailure(error))
    }

    // --- PlaybackStateListener Callbacks ---

    override fun onPlaybackStarted(generationId: Long) {
        Log.d(TAG, "Audio playback started for gen $generationId")
        emitNativeEvent("onPlaybackStarted", mapOf("generationId" to generationId))
    }

    override fun onPlaybackCompleted(generationId: Long) {
        Log.i(TAG, "Audio playback completed naturally for gen $generationId")
        if (generationId == generationCounter.get()) {
            // Commit completed turn to encrypted storage
            currentTurnId?.let { turnId ->
                val convId = activeSessionId ?: "default_voice_session"
                val spoken = spokenPhrasesBuffer.toString().trim()
                conversationManager.completeTurn(turnId, convId, spoken, spoken)
                currentTurnId = null
                spokenPhrasesBuffer.clear()
            }

            // Transition SPEAKING -> LISTENING for hands-free continuous loop
            stateMachine.transition(VoiceStateMachine.VoiceEvent.ResponseCompleted)
            sttEngine.reset()
            sttEngine.startRecognition()
            emitNativeEvent("onPlaybackCompleted", mapOf("generationId" to generationId))
        }
    }

    override fun onPlaybackInterrupted(generationId: Long) {
        Log.i(TAG, "Audio playback interrupted for gen $generationId")
        emitNativeEvent("onPlaybackInterrupted", mapOf("generationId" to generationId))
    }

    override fun onPlaybackError(generationId: Long, error: String) {
        Log.e(TAG, "Audio playback error for gen $generationId: $error")
        stateMachine.transition(VoiceStateMachine.VoiceEvent.PlaybackFailure(error))
        emitNativeEvent("onPlaybackError", mapOf(
            "generationId" to generationId,
            "error" to error
        ))
    }

    // --- AudioFocusManager.FocusChangeListener Callbacks ---

    override fun onFocusGained() {
        Log.i(TAG, "Audio focus restored")
    }

    override fun onFocusLostTransient(canDuck: Boolean) {
        Log.w(TAG, "Audio focus lost transiently (canDuck=$canDuck)")
        if (stateMachine.currentState is VoiceStateMachine.VoiceState.Speaking) {
            audioPlaybackManager.stopImmediate()
        }
    }

    override fun onFocusLostPermanent() {
        Log.w(TAG, "Audio focus lost permanently. Stopping session.")
        stopSession("Audio focus permanently lost")
    }

    private fun handleStateTransition(
        from: VoiceStateMachine.VoiceState,
        to: VoiceStateMachine.VoiceState,
        event: VoiceStateMachine.VoiceEvent
    ) {
        emitNativeEvent("onVoiceStateChanged", mapOf(
            "sessionId" to (activeSessionId ?: ""),
            "previousState" to from.name.name,
            "currentState" to to.name.name,
            "event" to event.toString(),
            "generationId" to generationCounter.get()
        ))
    }

    private fun emitNativeEvent(eventName: String, payload: Map<String, Any?>) {
        try {
            onNativeEventCallback?.invoke(eventName, payload)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to emit native event $eventName", e)
        }
    }
}
