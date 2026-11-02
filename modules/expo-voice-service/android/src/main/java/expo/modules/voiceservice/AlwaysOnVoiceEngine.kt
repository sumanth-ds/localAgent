package expo.modules.voiceservice

import android.content.Context
import android.content.res.AssetManager
import android.os.SystemClock
import android.util.Log
import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.KeywordSpotter
import com.k2fsa.sherpa.onnx.KeywordSpotterConfig
import com.k2fsa.sherpa.onnx.OnlineModelConfig
import com.k2fsa.sherpa.onnx.OnlineStream
import com.k2fsa.sherpa.onnx.OnlineTransducerModelConfig
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Production-grade Always-On Voice Engine orchestrator.
 *
 * Implements the 10-phase production architecture:
 * 1. Low-latency continuous capture (AudioCaptureManager)
 * 2. Dedicated Audio Frontend preprocessing (AudioFrontend)
 * 3. Lightweight non-strict VAD (LightweightVad)
 * 4. Sliding-window rolling audio buffer (SlidingWindowBuffer) & Zipformer2 KWS
 * 5. Multi-signal Confidence Engine (WakeConfidenceEngine)
 * 6. Lightweight secondary verifier (WakeVerifier)
 * 7. Clean state machine & instant low-latency handoff
 * 8. Zero-allocation loop for CPU/battery efficiency
 * 9. Privacy compliance (RAM-only processing, zero permanent audio storage)
 * 10. Robust recovery & health reporting
 */
class AlwaysOnVoiceEngine(
    private val context: Context,
    private val assets: AssetManager,
    private var config: WakeConfig = WakeConfig(),
    private val onWakeDetected: (WakeDiagnosticTelemetry) -> Unit,
    private val onStateChanged: (VoiceEngineState) -> Unit = {},
    private val onHealthChanged: (AudioHealthState) -> Unit = {},
    private val onError: (String) -> Unit = {}
) {
    companion object {
        private const val TAG = "AlwaysOnVoiceEngine"
        private const val MODEL_DIR = "sherpa-kws-mobile"
    }

    private val isRunning = AtomicBoolean(false)
    private var engineState = VoiceEngineState.IDLE
    private var healthState = AudioHealthState.UNHEALTHY

    // Core sub-engines
    private val audioFrontend = AudioFrontend(config.sampleRate)
    private val vad = LightweightVad(config.sampleRate)
    private val windowBuffer = SlidingWindowBuffer(config.windowSize)
    private val confidenceEngine = WakeConfidenceEngine(config)
    private val verifier = WakeVerifier(config)
    private var audioCapture: AudioCaptureManager? = null

    // Sherpa-ONNX model references
    private var spotter: KeywordSpotter? = null
    private var spotterStream: OnlineStream? = null

    // Preallocated working buffers for zero GC allocation in the audio loop
    private val captureBuffer = ShortArray(config.sampleRate / 10) // 100ms chunk (1600 samples)
    private val preprocessedBuffer = FloatArray(captureBuffer.size)
    private val candidateWindowBuffer = FloatArray(16_000) // 1.0s window for verification

    fun updateConfig(newConfig: WakeConfig) {
        this.config = newConfig
        confidenceEngine.updateConfig(newConfig)
        verifier.updateConfig(newConfig)
    }

    fun getCurrentState(): VoiceEngineState = engineState
    fun getHealthState(): AudioHealthState = healthState
    fun isActive(): Boolean = isRunning.get()

    private fun setState(newState: VoiceEngineState) {
        if (engineState != newState) {
            engineState = newState
            onStateChanged(newState)
        }
    }

    private fun setHealth(newHealth: AudioHealthState) {
        if (healthState != newHealth) {
            healthState = newHealth
            onHealthChanged(newHealth)
        }
    }

    /**
     * Initializes the Sherpa-ONNX Zipformer2 model and audio pipeline.
     */
    @Synchronized
    fun start(): Boolean {
        if (isRunning.get()) return true
        setState(VoiceEngineState.ALWAYS_ON)

        try {
            // 1. Initialize Sherpa-ONNX KeywordSpotter
            Log.i(TAG, "Initializing Sherpa-ONNX Zipformer2 KeywordSpotter...")
            val spotterConfig = KeywordSpotterConfig(
                featConfig = FeatureConfig(sampleRate = config.sampleRate, featureDim = 80),
                modelConfig = OnlineModelConfig(
                    transducer = OnlineTransducerModelConfig(
                        encoder = "$MODEL_DIR/encoder-epoch-12-avg-2-chunk-16-left-64.onnx",
                        decoder = "$MODEL_DIR/decoder-epoch-12-avg-2-chunk-16-left-64.onnx",
                        joiner = "$MODEL_DIR/joiner-epoch-12-avg-2-chunk-16-left-64.onnx",
                    ),
                    tokens = "$MODEL_DIR/tokens.txt",
                    numThreads = 1,
                    provider = "cpu",
                    modelType = "zipformer2",
                ),
                keywordsFile = "$MODEL_DIR/keywords.txt",
                keywordsScore = config.kwsScore,
                keywordsThreshold = config.kwsThreshold,
            )

            spotter = KeywordSpotter(assetManager = assets, config = spotterConfig)
            spotterStream = spotter?.createStream()
            setHealth(AudioHealthState.KWS_OK)

            // 2. Initialize Audio Capture
            audioCapture = AudioCaptureManager(
                context = context,
                sampleRate = config.sampleRate,
                onHealthStateChanged = { captureHealth ->
                    if (captureHealth == AudioHealthState.UNHEALTHY) {
                        setHealth(AudioHealthState.UNHEALTHY)
                    } else {
                        setHealth(AudioHealthState.MIC_OK)
                    }
                }
            )

            val captureStarted = audioCapture?.start() ?: false
            if (!captureStarted) {
                onError("Failed to start continuous audio capture")
                stop()
                return false
            }

            audioFrontend.reset()
            vad.reset()
            windowBuffer.clear()
            confidenceEngine.reset()

            isRunning.set(true)
            setHealth(AudioHealthState.AUDIO_PIPELINE_OK)
            Log.i(TAG, "Always-On Voice Engine successfully armed and running")
            return true
        } catch (e: Exception) {
            Log.e(TAG, "Initialization failed: ${e.message}", e)
            onError(e.message ?: "Failed to initialize wake engine")
            stop()
            return false
        }
    }

    /**
     * Executes one cycle of continuous audio reading and detection.
     * Should be called continuously from the dedicated audio thread.
     */
    fun processCycle(): Boolean {
        if (!isRunning.get()) return false

        val capture = audioCapture ?: return false
        val readCount = capture.read(captureBuffer, 0, captureBuffer.size)
        if (readCount <= 0) return true // Handled by capture recovery loop

        val cycleStartMs = SystemClock.elapsedRealtime()

        // Phase 2: Dedicated Audio Frontend Preprocessing
        val acousticFeatures = audioFrontend.process(
            inputShorts = captureBuffer,
            count = readCount,
            outFloats = preprocessedBuffer,
            lowVoiceMode = config.lowVoiceMode
        )

        // Phase 3: Lightweight VAD
        val vadProb = vad.computeSpeechProbability(
            samples = preprocessedBuffer,
            count = readCount,
            noiseFloor = acousticFeatures.noiseFloor,
            energyLevel = acousticFeatures.energyLevel,
            lowVoiceMode = config.lowVoiceMode
        )

        // Phase 4: Sliding-Window Buffer
        windowBuffer.append(preprocessedBuffer, readCount)

        // Stream into Sherpa-ONNX Zipformer2
        val stream = spotterStream ?: return true
        val kws = spotter ?: return true

        // Accept waveform into stream
        stream.acceptWaveform(preprocessedBuffer, sampleRate = config.sampleRate)

        var keywordMatched = false
        var kwsConfidence = 0.0f

        while (kws.isReady(stream)) {
            kws.decode(stream)
            val result = kws.getResult(stream)
            if (result.keyword.isNotBlank()) {
                keywordMatched = true
                kwsConfidence = 1.0f
                kws.reset(stream)
                break
            }
        }

        // If in COOLDOWN, skip candidate processing
        if (engineState == VoiceEngineState.COOLDOWN) {
            return true
        }

        // Phase 5: Confidence Engine Evaluation
        val assessment = confidenceEngine.evaluate(
            kwsRawScore = if (keywordMatched) 1.0f else (vadProb * 0.02f),
            keywordDetected = keywordMatched,
            vadProb = vadProb,
            features = acousticFeatures
        )

        if (!assessment.isCandidate) {
            if (engineState != VoiceEngineState.ALWAYS_ON) {
                setState(VoiceEngineState.ALWAYS_ON)
            }
            return true
        }

        // Candidate detected!
        val candidateTimeMs = SystemClock.elapsedRealtime()
        setState(VoiceEngineState.WAKE_CANDIDATE)
        Log.i(TAG, "Wake candidate: ${assessment.reason}")

        // Phase 6: Lightweight Wake Verifier
        setState(VoiceEngineState.VERIFYING)
        val extractedSamples = windowBuffer.extractRecentWindow(candidateWindowBuffer, 16_000)

        val verification = verifier.verify(
            candidateAudio = candidateWindowBuffer,
            sampleCount = extractedSamples,
            assessment = assessment,
            features = acousticFeatures,
            startTimeMs = cycleStartMs
        )

        val totalLatencyMs = SystemClock.elapsedRealtime() - cycleStartMs

        // Prepare diagnostic telemetry (WITHOUT storing raw audio, complying with privacy requirements)
        val telemetry = WakeDiagnosticTelemetry(
            timestampMs = System.currentTimeMillis(),
            noiseProfile = acousticFeatures.noiseProfile.name,
            energyLevel = acousticFeatures.energyLevel.name,
            vadScore = vadProb,
            kwsScore = if (keywordMatched) 1.0f else 0.0f,
            verifierResult = verification.verified,
            verifierConfidence = verification.confidence,
            detectionLatencyMs = totalLatencyMs,
            deviceModel = "${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}",
            backend = WakeModelMetadata.CURRENT.backend,
            healthState = healthState.name,
            errorState = null
        )

        if (verification.verified) {
            Log.i(TAG, "WAKE CONFIRMED! Latency=${totalLatencyMs}ms - Dispathing wake event")
            setState(VoiceEngineState.AWAKE)
            confidenceEngine.markWakeOccurred()
            onWakeDetected(telemetry)
            return false // Pause detection loop to allow full STT handoff
        } else {
            Log.d(TAG, "Verification rejected candidate: ${verification.reason}")
            setState(VoiceEngineState.ALWAYS_ON)
        }

        return true
    }

    /**
     * Pauses the wake detection engine safely for post-wake listening / STT.
     */
    @Synchronized
    fun pause() {
        isRunning.set(false)
        audioCapture?.stop()
        setState(VoiceEngineState.LISTENING)
    }

    /**
     * Enters post-command cooldown before re-arming KWS.
     */
    fun enterCooldown() {
        setState(VoiceEngineState.COOLDOWN)
    }

    /**
     * Completely stops and cleans up engine resources.
     */
    @Synchronized
    fun stop() {
        isRunning.set(false)
        setState(VoiceEngineState.IDLE)

        audioCapture?.stop()
        audioCapture = null

        try {
            spotterStream?.release()
        } catch (_: Exception) {}
        spotterStream = null

        try {
            spotter?.release()
        } catch (_: Exception) {}
        spotter = null

        setHealth(AudioHealthState.UNHEALTHY)
    }
}
