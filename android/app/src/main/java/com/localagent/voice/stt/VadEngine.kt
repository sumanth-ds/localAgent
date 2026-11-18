package com.localagent.voice.stt

import android.util.Log
import com.localagent.voice.VoiceSessionConfig
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.atomic.AtomicBoolean

/**
 * High-performance native Voice Activity Detector (VAD).
 *
 * Designed for 16kHz 16-bit Mono PCM audio in 20ms frames (320 samples / 640 bytes).
 * Supports:
 * 1. Rapid speech onset detection (< 60ms / 3 consecutive frames) for instant barge-in during TTS playback.
 * 2. Adaptive silence endpointing (450ms - 800ms) to trigger final utterance submission to STT/LLM.
 * 3. Dynamic acoustic noise floor tracking to prevent false triggers in noisy environments.
 */
class VadEngine(
    private val speechOnsetConsecutiveFrames: Int = 3, // 3 * 20ms = 60ms
    private val silenceEndpointMs: Long = 220L,
    private val minSpeechDurationMs: Long = 200L,
    private val onVadEventListener: VadEventListener? = null
) {
    companion object {
        private const val TAG = "VadEngine"
        private const val DEFAULT_ENERGY_THRESHOLD = 350.0
        private const val NOISE_FLOOR_ALPHA = 0.95
    }

    interface VadEventListener {
        /**
         * Fired immediately when user speech onset is confirmed.
         * Used by VoiceSessionManager to interrupt TTS playback and cancel LLM generation.
         */
        fun onSpeechOnset()

        /**
         * Fired when speech was active and silence has continued past the endpoint threshold.
         */
        fun onSpeechEndpoint()

        /**
         * Real-time speech probability for UI or diagnostics.
         */
        fun onSpeechProbability(probability: Float, isSpeech: Boolean)
    }

    private var noiseFloor = 100.0
    private var energyThreshold = DEFAULT_ENERGY_THRESHOLD
    private var consecutiveSpeechFrames = 0
    private var consecutiveSilenceFrames = 0

    private val isSpeechActive = AtomicBoolean(false)
    private var speechStartTimeMs = 0L
    private var lastSpeechTimestampMs = 0L

    fun isSpeaking(): Boolean = isSpeechActive.get()

    /**
     * Resets internal tracking state for a new conversational turn.
     */
    @Synchronized
    fun reset() {
        consecutiveSpeechFrames = 0
        consecutiveSilenceFrames = 0
        isSpeechActive.set(false)
        speechStartTimeMs = 0L
        lastSpeechTimestampMs = 0L
    }

    /**
     * Evaluates a single 20ms audio frame (640 bytes, 320 samples).
     *
     * @param pcmBytes Raw 16-bit PCM bytes.
     * @param sampleCount Number of samples (320 for 20ms at 16kHz).
     * @return true if the current frame is classified as speech.
     */
    @Synchronized
    fun processFrame(pcmBytes: ByteArray, sampleCount: Int): Boolean {
        if (pcmBytes.size < VoiceSessionConfig.BYTES_PER_FRAME) return false

        val shortBuffer = ByteBuffer.wrap(pcmBytes).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        var sumSquare = 0.0
        var zeroCrossings = 0
        var prevSample = 0

        val count = minOf(sampleCount, shortBuffer.remaining())
        for (i in 0 until count) {
            val sample = shortBuffer.get(i).toInt()
            sumSquare += (sample * sample).toDouble()
            if ((sample >= 0 && prevSample < 0) || (sample < 0 && prevSample >= 0)) {
                zeroCrossings++
            }
            prevSample = sample
        }

        val rms = Math.sqrt(sumSquare / count)
        val zcr = zeroCrossings.toDouble() / count

        // Adapt noise floor slowly during silence
        if (rms < energyThreshold) {
            noiseFloor = (NOISE_FLOOR_ALPHA * noiseFloor) + ((1.0 - NOISE_FLOOR_ALPHA) * rms)
            energyThreshold = maxOf(DEFAULT_ENERGY_THRESHOLD, noiseFloor * 2.5)
        }

        // Voice probability heuristic (energy + ZCR bounds typical for human vocal cords)
        val isFrameSpeech = rms > energyThreshold && zcr in 0.02..0.45
        val probability = (rms / (energyThreshold * 2.0)).coerceIn(0.0, 1.0).toFloat()

        onVadEventListener?.onSpeechProbability(probability, isFrameSpeech)

        val now = System.currentTimeMillis()

        if (isFrameSpeech) {
            consecutiveSpeechFrames++
            consecutiveSilenceFrames = 0

            if (consecutiveSpeechFrames >= speechOnsetConsecutiveFrames) {
                if (!isSpeechActive.get()) {
                    isSpeechActive.set(true)
                    speechStartTimeMs = now
                    Log.i(TAG, "VAD speech onset confirmed (RMS=${rms.toInt()}, threshold=${energyThreshold.toInt()})")
                    onVadEventListener?.onSpeechOnset()
                }
                lastSpeechTimestampMs = now
            }
        } else {
            consecutiveSilenceFrames++
            consecutiveSpeechFrames = 0

            if (isSpeechActive.get()) {
                val silenceDuration = now - lastSpeechTimestampMs
                val totalSpeechDuration = lastSpeechTimestampMs - speechStartTimeMs

                // Adaptive silence thresholding (AUDIT-PERF-001):
                // For utterances longer than 2000ms where energy drops below noise floor,
                // finalize at 180ms to minimize conversational turn-around latency.
                val effectiveSilenceEndpoint = if (totalSpeechDuration >= 2000L && rms < noiseFloor * 1.2) {
                    minOf(silenceEndpointMs, 180L)
                } else {
                    silenceEndpointMs
                }

                if (silenceDuration >= effectiveSilenceEndpoint && totalSpeechDuration >= minSpeechDurationMs) {
                    Log.i(TAG, "VAD speech endpoint reached: silence=${silenceDuration}ms, speech=${totalSpeechDuration}ms, effectiveEndpoint=${effectiveSilenceEndpoint}ms")
                    isSpeechActive.set(false)
                    onVadEventListener?.onSpeechEndpoint()
                    reset()
                }
            }
        }

        return isFrameSpeech
    }
}
