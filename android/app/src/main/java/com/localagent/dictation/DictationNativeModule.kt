package com.localagent.dictation

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * DictationNativeModule — React Native bridge for the Kyvanta dictation system.
 *
 * Exposed module name: "DictationNativeModule"
 *
 * Methods:
 *   startDictation()         — start a session (must be called from user gesture)
 *   stopDictation()          — stop gracefully
 *   setLanguage(lang)        — set STT language (auto, en-US, hi-IN, ta-IN)
 *   getDictationStatus()     — returns current state + session ID
 *   requestOverlayPermission()     — opens SYSTEM_ALERT_WINDOW settings
 *   requestAccessibilityPermission() — opens Accessibility settings
 *   showFloatingBubble()     — show the floating mic overlay
 *   hideFloatingBubble()     — hide the floating mic overlay
 *
 * Events emitted to JS:
 *   kyvanta:dictation:stateChange  — { state, provisional, committed, errorCode?, errorMessage? }
 */
class DictationNativeModule(
    private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    companion object {
        const val NAME = "DictationNativeModule"
    }

    override fun getName(): String = NAME

    private val floatingOverlay: FloatingOverlayService by lazy {
        FloatingOverlayService.getInstance(reactContext, reactContext)
    }

    private val sessionManager: DictationSessionManager by lazy {
        DictationSessionManager.getInstance(reactContext) { event ->
            sendEvent(event)
            floatingOverlay.updateState(event.state)
        }
    }

    // ─── React Methods ────────────────────────────────────────────────────────

    @ReactMethod
    fun startDictation(promise: Promise) {
        try {
            if (!Settings.canDrawOverlays(reactContext)) {
                promise.reject("OVERLAY_PERMISSION_MISSING", "SYSTEM_ALERT_WINDOW permission not granted")
                return
            }
            startDictationForegroundService()
            sessionManager.startDictation()
            promise.resolve(sessionManager.getSessionId())
        } catch (e: Exception) {
            promise.reject("START_DICTATION_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun stopDictation(promise: Promise) {
        try {
            sessionManager.stopDictation()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("STOP_DICTATION_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun setLanguage(language: String, promise: Promise) {
        // Language is passed to the STT engine on next session start
        // Store in SharedPreferences for retrieval by DictationSessionManager
        try {
            reactContext.getSharedPreferences("kyvanta_dictation", 0)
                .edit()
                .putString("language", language)
                .apply()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SET_LANGUAGE_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getDictationStatus(promise: Promise) {
        try {
            val state = sessionManager.getCurrentState()
            val map = Arguments.createMap().apply {
                putString("state", state.name)
                putString("sessionId", sessionManager.getSessionId() ?: "")
                putBoolean("isActive", state.isActive())
                putBoolean("overlayPermission", Settings.canDrawOverlays(reactContext))
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("GET_STATUS_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun requestOverlayPermission(promise: Promise) {
        try {
            if (Settings.canDrawOverlays(reactContext)) {
                promise.resolve(true)
                return
            }
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:${reactContext.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            reactContext.startActivity(intent)
            promise.resolve(false) // Will be re-checked when user returns
        } catch (e: Exception) {
            promise.reject("OVERLAY_PERMISSION_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun requestAccessibilityPermission(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ACCESSIBILITY_PERMISSION_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun requestImeSetup(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_INPUT_METHOD_SETTINGS)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("IME_SETUP_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun showFloatingBubble(promise: Promise) {
        try {
            if (!Settings.canDrawOverlays(reactContext)) {
                promise.reject("OVERLAY_PERMISSION_MISSING", "Grant SYSTEM_ALERT_WINDOW first")
                return
            }
            floatingOverlay.show()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SHOW_BUBBLE_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun hideFloatingBubble(promise: Promise) {
        try {
            floatingOverlay.hide()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("HIDE_BUBBLE_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun setAutoShowOnInputFocus(enabled: Boolean, promise: Promise) {
        try {
            floatingOverlay.setAutoShowEnabled(enabled)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SET_AUTO_SHOW_ERROR", e.message, e)
        }
    }

    // Required for React Native NativeEventEmitter
    @ReactMethod
    fun addListener(eventName: String) {}

    @ReactMethod
    fun removeListeners(count: Int) {}

    // ─── Private helpers ──────────────────────────────────────────────────────

    private fun startDictationForegroundService() {
        val intent = Intent(reactContext, DictationForegroundService::class.java).apply {
            action = DictationForegroundService.ACTION_START
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            reactContext.startForegroundService(intent)
        } else {
            reactContext.startService(intent)
        }
    }

    private fun sendEvent(event: DictationEvent) {
        if (!reactContext.hasActiveReactInstance()) return
        try {
            val params = Arguments.createMap().apply {
                putString("state", event.state.name)
                putString("provisional", event.provisional)
                putString("committed", event.committed)
                event.errorCode?.let { putString("errorCode", it) }
                event.errorMessage?.let { putString("errorMessage", it) }
            }
            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                ?.emit("kyvanta:dictation:stateChange", params)
        } catch (e: Exception) {
            android.util.Log.w(NAME, "Failed to send event: ${e.message}")
        }
    }
}
