package com.localagent.speech

import android.os.Build
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.SpeechRecognizer
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import java.util.concurrent.Executors

/**
 * React Native native module that exposes Android API 33+ [RecognitionSupport] to JavaScript.
 *
 * Exposed JS name: `SpeechCapabilityModule`
 *
 * Methods available in JS:
 * - `checkRecognitionSupport(language: string): Promise<SpeechSupportResult>`
 * - `isOnDeviceRecognitionAvailable(): Promise<boolean>`
 *
 * On devices running API < 33 both methods resolve gracefully with empty / false values
 * so the JS layer never needs to gate calls behind version checks.
 */
class SpeechCapabilityModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "SpeechCapabilityModule"

    // ─── Public API ───────────────────────────────────────────────────────────

    /**
     * Queries the Android [SpeechRecognizer] for recognition support information.
     *
     * Resolves to a JS object with shape:
     * ```
     * {
     *   onDeviceLanguages:   string[],   // fully supported on-device
     *   installedLanguages:  string[],   // installed but may need network for some features
     *   networkLanguages:    string[],   // languages that are NOT supported in silence mode
     * }
     * ```
     * On API < 33 all three arrays are empty.
     *
     * @param language BCP-47 language tag passed to [SpeechRecognizer.checkRecognitionSupport].
     * @param promise  Resolved with the support map, or rejected on recognizer error.
     */
    @ReactMethod
    fun checkRecognitionSupport(language: String, promise: Promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            // API < 33 — return empty capability object so JS layer can degrade gracefully
            promise.resolve(buildEmptySupportMap())
            return
        }

        val executor = Executors.newSingleThreadExecutor()

        try {
            val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(reactApplicationContext)

            recognizer.checkRecognitionSupport(
                buildRecognitionSupportIntent(language),
                executor,
                object : RecognitionSupportCallback {
                    override fun onSupportResult(recognitionSupport: RecognitionSupport) {
                        try {
                            val map: WritableMap = Arguments.createMap()

                            map.putArray(
                                "onDeviceLanguages",
                                stringListToWritableArray(
                                    recognitionSupport.supportedOnDeviceLanguages
                                )
                            )
                            map.putArray(
                                "installedLanguages",
                                stringListToWritableArray(
                                    recognitionSupport.installedOnDeviceLanguages
                                )
                            )
                            // Online/network recognition languages supported by the service
                            map.putArray(
                                "networkLanguages",
                                stringListToWritableArray(
                                    recognitionSupport.onlineLanguages
                                )
                            )

                            promise.resolve(map)
                        } catch (e: Exception) {
                            promise.reject("SUPPORT_MAP_ERROR", "Failed to build support map: ${e.message}", e)
                        } finally {
                            recognizer.destroy()
                            executor.shutdown()
                        }
                    }

                    override fun onError(errorCode: Int) {
                        recognizer.destroy()
                        executor.shutdown()
                        promise.reject(
                            "RECOGNITION_SUPPORT_ERROR",
                            "RecognitionSupportCallback.onError: code=$errorCode"
                        )
                    }
                }
            )
        } catch (e: Exception) {
            executor.shutdown()
            promise.reject("RECOGNIZER_INIT_ERROR", "Failed to create SpeechRecognizer: ${e.message}", e)
        }
    }

    /**
     * Resolves with `true` when the device supports on-device (offline) speech recognition,
     * `false` otherwise.
     *
     * Uses [SpeechRecognizer.isOnDeviceRecognitionAvailable] which is available on API 31+.
     * Returns `false` on older devices.
     *
     * @param promise Resolved with a boolean; never rejected.
     */
    @ReactMethod
    fun isOnDeviceRecognitionAvailable(promise: Promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            // API 31 required for isOnDeviceRecognitionAvailable
            promise.resolve(false)
            return
        }

        try {
            val available = SpeechRecognizer.isOnDeviceRecognitionAvailable(reactApplicationContext)
            promise.resolve(available)
        } catch (e: Exception) {
            // Fail-open: surface false rather than rejecting — the JS layer will fall back
            // to network recognition automatically.
            promise.resolve(false)
        }
    }

    // ─── Private helpers ──────────────────────────────────────────────────────

    /**
     * Builds a [WritableMap] with three empty arrays, used as the API < 33 fallback.
     */
    private fun buildEmptySupportMap(): WritableMap {
        val map: WritableMap = Arguments.createMap()
        map.putArray("onDeviceLanguages", Arguments.createArray())
        map.putArray("installedLanguages", Arguments.createArray())
        map.putArray("networkLanguages", Arguments.createArray())
        return map
    }

    /**
     * Builds the [android.content.Intent] required by [SpeechRecognizer.checkRecognitionSupport].
     */
    private fun buildRecognitionSupportIntent(language: String): android.content.Intent {
        return android.content.Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, language)
        }
    }

    /**
     * Converts a [List] of [String] into a React Native [WritableArray].
     * Returns an empty array when [list] is null.
     */
    private fun stringListToWritableArray(list: List<String>?): WritableArray {
        val array = Arguments.createArray()
        list?.forEach { array.pushString(it) }
        return array
    }
}
