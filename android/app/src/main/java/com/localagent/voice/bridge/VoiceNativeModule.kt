package com.localagent.voice.bridge

import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.localagent.voice.VoiceSessionManager

/**
 * Turbo / Native Module bridge exposing the native VoiceSessionManager to React Native.
 */
class VoiceNativeModule(
    private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    companion object {
        const val NAME = "VoiceNativeModule"
    }

    override fun getName(): String = NAME

    private val voiceSessionManager by lazy {
        VoiceSessionManager.getInstance(reactContext) { eventName, payload ->
            sendEvent(eventName, payload)
        }
    }

    @ReactMethod
    fun startSession(continuous: Boolean, promise: Promise) {
        try {
            val started = voiceSessionManager.startSession()
            if (started) {
                promise.resolve(voiceSessionManager.getSnapshot().sessionId)
            } else {
                promise.reject("START_SESSION_FAILED", "Failed to start native voice session")
            }
        } catch (e: Exception) {
            promise.reject("START_SESSION_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun stopSession(reason: String, promise: Promise) {
        try {
            voiceSessionManager.stopSession(reason)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("STOP_SESSION_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun interrupt(promise: Promise) {
        try {
            voiceSessionManager.interrupt("Manual user interrupt")
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("INTERRUPT_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun submitFinalTranscript(transcript: String, promise: Promise) {
        try {
            voiceSessionManager.onFinalTranscriptReceived(transcript)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SUBMIT_TRANSCRIPT_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun submitPartialTranscript(transcript: String, promise: Promise) {
        try {
            voiceSessionManager.onPartialTranscriptReceived(transcript)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SUBMIT_PARTIAL_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun submitResponseAvailable(responseText: String, promise: Promise) {
        try {
            voiceSessionManager.onResponseAvailable(responseText)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SUBMIT_RESPONSE_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getSnapshot(promise: Promise) {
        try {
            val snapshot = voiceSessionManager.getSnapshot()
            val map = Arguments.createMap().apply {
                putString("sessionId", snapshot.sessionId ?: "")
                putString("state", snapshot.state)
                putDouble("generationId", snapshot.generationId.toDouble())
                putBoolean("isRecording", snapshot.isRecording)
                putBoolean("isPlaying", snapshot.isPlaying)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("GET_SNAPSHOT_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required for React Native event emitter
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required for React Native event emitter
    }

    private fun sendEvent(eventName: String, params: Map<String, Any?>) {
        val map = Arguments.createMap()
        for ((key, value) in params) {
            when (value) {
                null -> map.putNull(key)
                is String -> map.putString(key, value)
                is Int -> map.putInt(key, value)
                is Long -> map.putDouble(key, value.toDouble())
                is Double -> map.putDouble(key, value)
                is Float -> map.putDouble(key, value.toDouble())
                is Boolean -> map.putBoolean(key, value)
                else -> map.putString(key, value.toString())
            }
        }

        if (reactContext.hasActiveReactInstance()) {
            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                ?.emit(eventName, map)
        }
    }
}
