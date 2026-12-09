package com.localagent.voice

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.util.Log

/**
 * Handles Android system audio focus lifecycle.
 * Ensures the voice assistant does not conflict with phone calls, alarms, or media players.
 */
class AudioFocusManager(
    private val context: Context,
    private val onFocusChangeListener: FocusChangeListener? = null
) {
    companion object {
        private const val TAG = "AudioFocusManager"
    }

    interface FocusChangeListener {
        fun onFocusGained()
        fun onFocusLostTransient(canDuck: Boolean)
        fun onFocusLostPermanent()
    }

    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    private var focusRequest: AudioFocusRequest? = null
    @Volatile var hasFocus: Boolean = false
        private set

    private val audioFocusChangeListener = AudioManager.OnAudioFocusChangeListener { focusChange ->
        when (focusChange) {
            AudioManager.AUDIOFOCUS_GAIN -> {
                Log.i(TAG, "Audio focus gained/restored")
                hasFocus = true
                onFocusChangeListener?.onFocusGained()
            }
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
                Log.w(TAG, "Audio focus lost transiently")
                hasFocus = false
                onFocusChangeListener?.onFocusLostTransient(canDuck = false)
            }
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> {
                Log.w(TAG, "Audio focus lost transiently (can duck)")
                hasFocus = false
                onFocusChangeListener?.onFocusLostTransient(canDuck = true)
            }
            AudioManager.AUDIOFOCUS_LOSS -> {
                Log.w(TAG, "Audio focus lost permanently")
                hasFocus = false
                onFocusChangeListener?.onFocusLostPermanent()
            }
        }
    }

    /**
     * Requests transient exclusive audio focus for voice interaction.
     */
    @Synchronized
    fun requestFocus(): Boolean {
        val am = audioManager ?: return false
        if (hasFocus) return true

        val result = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val playbackAttributes = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()

            val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
                .setAudioAttributes(playbackAttributes)
                .setAcceptsDelayedFocusGain(false)
                .setOnAudioFocusChangeListener(audioFocusChangeListener)
                .build()

            focusRequest = request
            am.requestAudioFocus(request)
        } else {
            @Suppress("DEPRECATION")
            am.requestAudioFocus(
                audioFocusChangeListener,
                AudioManager.STREAM_VOICE_CALL,
                AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE
            )
        }

        hasFocus = (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED)
        Log.i(TAG, "Request audio focus result: $hasFocus")
        return hasFocus
    }

    /**
     * Releases audio focus back to the Android system.
     */
    @Synchronized
    fun abandonFocus() {
        val am = audioManager ?: return
        if (!hasFocus && focusRequest == null) return

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            focusRequest?.let { am.abandonAudioFocusRequest(it) }
            focusRequest = null
        } else {
            @Suppress("DEPRECATION")
            am.abandonAudioFocus(audioFocusChangeListener)
        }

        hasFocus = false
        Log.i(TAG, "Audio focus abandoned")
    }
}
