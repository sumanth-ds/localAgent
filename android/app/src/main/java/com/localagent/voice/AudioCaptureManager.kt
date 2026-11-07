package com.localagent.voice

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.AutomaticGainControl
import android.media.audiofx.NoiseSuppressor
import android.os.Process
import android.util.Log
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Native AudioCaptureManager for local voice processing.
 *
 * Captures continuous 16,000 Hz, 16-bit Mono PCM audio in 20ms frames (320 samples / 640 bytes)
 * on a dedicated high-priority native audio thread.
 *
 * Guarantees:
 * - Single continuous AudioRecord instance during a voice session (no rapid open/close).
 * - Remains active during speech playback (SPEAKING state) to enable instant barge-in detection.
 * - Attaches hardware AcousticEchoCanceler (AEC), NoiseSuppressor (NS), and AGC when supported.
 */
class AudioCaptureManager(
    private val context: Context
) {
    companion object {
        private const val TAG = "AudioCaptureManager"
    }

    fun interface AudioFrameListener {
        fun onAudioFrame(pcmBytes: ByteArray, sampleCount: Int)
    }

    private var audioRecord: AudioRecord? = null
    private var captureThread: Thread? = null
    private val isCapturing = AtomicBoolean(false)

    private var echoCanceler: AcousticEchoCanceler? = null
    private var noiseSuppressor: NoiseSuppressor? = null
    private var gainControl: AutomaticGainControl? = null

    private val frameListeners = CopyOnWriteArrayList<AudioFrameListener>()

    fun addFrameListener(listener: AudioFrameListener) {
        frameListeners.add(listener)
    }

    fun removeFrameListener(listener: AudioFrameListener) {
        frameListeners.remove(listener)
    }

    fun isRecording(): Boolean = isCapturing.get()

    fun getAudioSessionId(): Int = audioRecord?.audioSessionId ?: 0

    /**
     * Initializes and starts the continuous 16kHz PCM audio capture thread.
     *
     * @return true if AudioRecord successfully initialized and began recording, false otherwise.
     */
    @SuppressLint("MissingPermission")
    @Synchronized
    fun startCapture(): Boolean {
        if (isCapturing.get()) {
            Log.d(TAG, "Audio capture is already active.")
            return true
        }

        try {
            val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            // Enable VoIP communication mode for hardware AEC and optimal echo path estimation
            audioManager?.mode = AudioManager.MODE_IN_COMMUNICATION

            val minBufferSize = AudioRecord.getMinBufferSize(
                VoiceSessionConfig.SAMPLE_RATE_HZ,
                VoiceSessionConfig.CHANNEL_CONFIG_IN,
                VoiceSessionConfig.AUDIO_FORMAT
            )

            if (minBufferSize <= 0) {
                Log.e(TAG, "Hardware reported invalid buffer size: $minBufferSize")
                return false
            }

            // Ensure buffer size is at least MIN_BUFFER_FRAMES * frame size (e.g. 4 frames = 2560 bytes)
            val bufferSizeInBytes = maxOf(
                minBufferSize,
                VoiceSessionConfig.BYTES_PER_FRAME * VoiceSessionConfig.MIN_BUFFER_FRAMES
            )

            val record = AudioRecord(
                VoiceSessionConfig.AUDIO_SOURCE,
                VoiceSessionConfig.SAMPLE_RATE_HZ,
                VoiceSessionConfig.CHANNEL_CONFIG_IN,
                VoiceSessionConfig.AUDIO_FORMAT,
                bufferSizeInBytes
            )

            if (record.state != AudioRecord.STATE_INITIALIZED) {
                Log.e(TAG, "AudioRecord failed to initialize. State: ${record.state}")
                record.release()
                return false
            }

            audioRecord = record
            attachHardwareAudioEffects(record.audioSessionId)

            record.startRecording()
            isCapturing.set(true)

            // Start dedicated high-priority native capture loop
            captureThread = Thread({
                runCaptureLoop()
            }, "VoiceAgent-AudioCapture").apply {
                priority = Thread.MAX_PRIORITY
                start()
            }

            Log.i(TAG, "Audio capture successfully started at ${VoiceSessionConfig.SAMPLE_RATE_HZ}Hz (frame: ${VoiceSessionConfig.BYTES_PER_FRAME} bytes)")
            return true
        } catch (e: Exception) {
            Log.e(TAG, "Exception starting audio capture", e)
            releaseInternal()
            return false
        }
    }

    /**
     * Dedicated native audio capture loop running at THREAD_PRIORITY_URGENT_AUDIO.
     * Reads exactly 20ms frames (320 samples, 640 bytes) and delivers to subscribers.
     */
    private fun runCaptureLoop() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)

        val frameBuffer = ByteArray(VoiceSessionConfig.BYTES_PER_FRAME)
        val sampleCount = VoiceSessionConfig.SAMPLES_PER_FRAME

        while (isCapturing.get() && !Thread.currentThread().isInterrupted) {
            val record = audioRecord ?: break

            var bytesReadTotal = 0
            while (bytesReadTotal < VoiceSessionConfig.BYTES_PER_FRAME && isCapturing.get()) {
                val readResult = record.read(
                    frameBuffer,
                    bytesReadTotal,
                    VoiceSessionConfig.BYTES_PER_FRAME - bytesReadTotal
                )

                if (readResult > 0) {
                    bytesReadTotal += readResult
                } else if (readResult == AudioRecord.ERROR_INVALID_OPERATION || readResult == AudioRecord.ERROR_BAD_VALUE) {
                    Log.e(TAG, "AudioRecord read error: $readResult")
                    break
                }
            }

            if (bytesReadTotal == VoiceSessionConfig.BYTES_PER_FRAME) {
                // Dispatch frame copy to listeners to avoid race condition with the next frame
                val frameCopy = frameBuffer.copyOf()
                for (listener in frameListeners) {
                    try {
                        listener.onAudioFrame(frameCopy, sampleCount)
                    } catch (t: Throwable) {
                        Log.w(TAG, "Error in audio frame subscriber", t)
                    }
                }
            }
        }
        Log.d(TAG, "Exited audio capture loop.")
    }

    /**
     * Attaches hardware audio preprocessing if supported by the Android device chipset.
     */
    private fun attachHardwareAudioEffects(audioSessionId: Int) {
        try {
            if (AcousticEchoCanceler.isAvailable()) {
                echoCanceler = AcousticEchoCanceler.create(audioSessionId)?.apply {
                    enabled = true
                    Log.i(TAG, "Hardware AcousticEchoCanceler enabled on session $audioSessionId")
                }
            }
            if (NoiseSuppressor.isAvailable()) {
                noiseSuppressor = NoiseSuppressor.create(audioSessionId)?.apply {
                    enabled = true
                    Log.i(TAG, "Hardware NoiseSuppressor enabled on session $audioSessionId")
                }
            }
            if (AutomaticGainControl.isAvailable()) {
                gainControl = AutomaticGainControl.create(audioSessionId)?.apply {
                    enabled = true
                    Log.i(TAG, "Hardware AutomaticGainControl enabled on session $audioSessionId")
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to attach hardware audio effects: ${e.message}")
        }
    }

    /**
     * Stops continuous capture and releases AudioRecord.
     */
    @Synchronized
    fun stopCapture() {
        if (!isCapturing.get()) return
        Log.i(TAG, "Stopping audio capture...")
        isCapturing.set(false)

        captureThread?.interrupt()
        try {
            captureThread?.join(500)
        } catch (_: InterruptedException) {}
        captureThread = null

        releaseInternal()
    }

    private fun releaseInternal() {
        isCapturing.set(false)

        try {
            echoCanceler?.release()
            noiseSuppressor?.release()
            gainControl?.release()
        } catch (_: Exception) {}
        echoCanceler = null
        noiseSuppressor = null
        gainControl = null

        try {
            if (audioRecord?.state == AudioRecord.STATE_INITIALIZED) {
                if (audioRecord?.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                    audioRecord?.stop()
                }
            }
            audioRecord?.release()
        } catch (e: Exception) {
            Log.w(TAG, "Error releasing AudioRecord", e)
        }
        audioRecord = null

        try {
            val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            audioManager?.mode = AudioManager.MODE_NORMAL
        } catch (_: Exception) {}
    }
}
