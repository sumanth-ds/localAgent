package com.localagent.voice

import android.media.AudioFormat
import android.media.MediaRecorder

/**
 * Audio pipeline configuration constants for production voice session.
 * Standardized on 16kHz Mono 16-bit PCM with 20ms frame slicing.
 */
object VoiceSessionConfig {
    const val SAMPLE_RATE_HZ = 16_000
    const val CHANNEL_CONFIG_IN = AudioFormat.CHANNEL_IN_MONO
    const val CHANNEL_CONFIG_OUT = AudioFormat.CHANNEL_OUT_MONO
    const val AUDIO_FORMAT = AudioFormat.ENCODING_PCM_16BIT

    const val FRAME_DURATION_MS = 20
    const val BYTES_PER_SAMPLE = 2 // 16-bit PCM = 2 bytes per sample

    /** 16,000 samples/sec * 0.020 sec = 320 samples per 20ms frame */
    const val SAMPLES_PER_FRAME = (SAMPLE_RATE_HZ * FRAME_DURATION_MS) / 1000

    /** 320 samples * 2 bytes = 640 bytes per 20ms frame */
    const val BYTES_PER_FRAME = SAMPLES_PER_FRAME * BYTES_PER_SAMPLE

    /** Recommended ring buffer capacity: at least 4 to 8 frames (80-160ms) */
    const val MIN_BUFFER_FRAMES = 4

    const val AUDIO_SOURCE = MediaRecorder.AudioSource.VOICE_COMMUNICATION

    const val DEFAULT_INACTIVITY_TIMEOUT_MS = 7_000L
    const val MAX_INTERRUPTION_LATENCY_MS = 200L
}
