package com.localagent.voice.tts

import android.content.Context
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Log
import java.io.File
import java.io.FileInputStream
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Android system TextToSpeech implementation of LocalTtsEngine.
 *
 * Uses the device's built-in Android TTS engine (Google TTS, Samsung TTS, etc.).
 * Operates out of the box with zero external model downloads (~0 MB APK footprint).
 */
class AndroidSystemTtsEngine(
    private val context: Context
) : LocalTtsEngine, TextToSpeech.OnInitListener {

    companion object {
        private const val TAG = "AndroidSystemTtsEngine"
        private const val SYNTHESIS_TIMEOUT_MS = 5000L
    }

    override val engineName: String = "Android-System-TTS"

    private val initialized = AtomicBoolean(false)
    override val isInitialized: Boolean get() = initialized.get()

    private var tts: TextToSpeech? = null
    private var currentLanguage: String = "en-US"
    private val initLatch = CountDownLatch(1)

    init {
        try {
            tts = TextToSpeech(context.applicationContext, this)
        } catch (e: Exception) {
            Log.e(TAG, "Error instantiating Android TextToSpeech", e)
        }
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            val locale = Locale.forLanguageTag(currentLanguage)
            val langResult = tts?.setLanguage(locale)
            if (langResult == TextToSpeech.LANG_MISSING_DATA || langResult == TextToSpeech.LANG_NOT_SUPPORTED) {
                Log.w(TAG, "Language $currentLanguage not fully supported, falling back to Locale.US")
                tts?.setLanguage(Locale.US)
            }
            initialized.set(true)
            Log.i(TAG, "Android TextToSpeech initialized successfully with language $currentLanguage")
        } else {
            Log.e(TAG, "Android TextToSpeech initialization failed with status $status")
            initialized.set(false)
        }
        initLatch.countDown()
    }

    override fun initialize(modelDirectory: String?, language: String): Boolean {
        this.currentLanguage = language
        if (!initialized.get()) {
            try {
                initLatch.await(2000, TimeUnit.MILLISECONDS)
            } catch (e: InterruptedException) {
                Log.w(TAG, "Interrupted while waiting for TextToSpeech init")
            }
        }
        if (initialized.get()) {
            val locale = Locale.forLanguageTag(language)
            tts?.setLanguage(locale)
        }
        return initialized.get()
    }

    override fun synthesizePhrase(text: String, generationId: Long): ByteArray? {
        if (!initialized.get()) {
            Log.w(TAG, "Cannot synthesize: Android TextToSpeech is not initialized")
            return null
        }

        val cleanText = text.trim()
        if (cleanText.isEmpty()) return null

        val tempFile = File(context.cacheDir, "tts_synth_${generationId}_${System.nanoTime()}.wav")
        val latch = CountDownLatch(1)
        val utteranceId = "utt_${generationId}_${System.nanoTime()}"
        val params = Bundle()

        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(uttId: String?) {}

            override fun onDone(uttId: String?) {
                if (uttId == utteranceId) {
                    latch.countDown()
                }
            }

            @Deprecated("Deprecated in Java")
            override fun onError(uttId: String?) {
                if (uttId == utteranceId) {
                    Log.e(TAG, "Utterance error for $uttId")
                    latch.countDown()
                }
            }

            override fun onError(uttId: String?, errorCode: Int) {
                if (uttId == utteranceId) {
                    Log.e(TAG, "Utterance error $errorCode for $uttId")
                    latch.countDown()
                }
            }
        })

        try {
            val res = tts?.synthesizeToFile(cleanText, params, tempFile, utteranceId)
            if (res != TextToSpeech.SUCCESS) {
                Log.w(TAG, "synthesizeToFile returned code $res for phrase: '$cleanText'")
                return null
            }

            val completed = latch.await(SYNTHESIS_TIMEOUT_MS, TimeUnit.MILLISECONDS)
            if (!completed || !tempFile.exists() || tempFile.length() == 0L) {
                Log.w(TAG, "Synthesis timed out or output file empty for phrase: '$cleanText'")
                tempFile.delete()
                return null
            }

            val fileBytes = tempFile.readBytes()
            tempFile.delete()

            // If file has a standard 44-byte WAV header, extract raw PCM samples
            return if (fileBytes.size > 44 && fileBytes[0] == 'R'.code.toByte() && fileBytes[1] == 'I'.code.toByte()) {
                fileBytes.copyOfRange(44, fileBytes.size)
            } else {
                fileBytes
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error synthesizing phrase via Android TTS", e)
            tempFile.delete()
            return null
        }
    }

    override fun stop() {
        try {
            tts?.stop()
        } catch (e: Exception) {
            Log.w(TAG, "Error stopping Android TextToSpeech", e)
        }
    }

    override fun release() {
        try {
            tts?.stop()
            tts?.shutdown()
            tts = null
            initialized.set(false)
        } catch (e: Exception) {
            Log.w(TAG, "Error releasing Android TextToSpeech", e)
        }
    }
}
