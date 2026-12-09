package com.localagent.dictation

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.view.inputmethod.InputMethodManager
import androidx.core.content.ContextCompat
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
    fun notifyAssistantBridgeReady(promise: Promise) {
        try {
            GlobalAssistantController.getInstance(reactContext).setCommandDispatcher { requestId, text ->
                if (reactContext.hasActiveReactInstance()) {
                    val params = Arguments.createMap().apply {
                        putString("requestId", requestId)
                        putString("text", text)
                    }
                    reactContext
                        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                        ?.emit("kyvanta:assistant:command", params)
                }
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ASSISTANT_BRIDGE_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun submitAssistantResponse(requestId: String, responseText: String, promise: Promise) {
        try {
            GlobalAssistantController.getInstance(reactContext).onBridgeResponse(requestId, responseText)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SUBMIT_RESPONSE_ERROR", e.message, e)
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

    @ReactMethod
    fun setAlwaysShowFloatingMic(enabled: Boolean, promise: Promise) {
        try {
            if (enabled && !Settings.canDrawOverlays(reactContext)) {
                promise.resolve(false)
                return
            }
            floatingOverlay.setAlwaysShowEnabled(enabled)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SET_ALWAYS_SHOW_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun isAlwaysShowFloatingMic(promise: Promise) {
        try {
            promise.resolve(floatingOverlay.isAlwaysShowEnabled())
        } catch (e: Exception) {
            promise.reject("IS_ALWAYS_SHOW_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getSetupStatus(promise: Promise) {
        try {
            val micGranted = ContextCompat.checkSelfPermission(
                reactContext,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED

            val notifGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                ContextCompat.checkSelfPermission(
                    reactContext,
                    Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED
            } else {
                true
            }

            val overlayGranted = Settings.canDrawOverlays(reactContext)

            val enabledA11y = Settings.Secure.getString(
                reactContext.contentResolver,
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            ).orEmpty()
            val accessibilityEnabled = DictationAccessibilityService.activeInstance != null ||
                enabledA11y.contains(reactContext.packageName)

            val imm = reactContext.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
            val imeEnabled = imm?.enabledInputMethodList?.any {
                it.packageName == reactContext.packageName
            } == true
            val defaultIme = Settings.Secure.getString(
                reactContext.contentResolver,
                Settings.Secure.DEFAULT_INPUT_METHOD
            ).orEmpty()
            val imeSelected = defaultIme.contains(reactContext.packageName)

            val pm = reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
            val batteryUnrestricted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                pm?.isIgnoringBatteryOptimizations(reactContext.packageName) == true
            } else {
                true
            }

            val map = Arguments.createMap().apply {
                putBoolean("microphone", micGranted)
                putBoolean("notifications", notifGranted)
                putBoolean("overlay", overlayGranted)
                putBoolean("accessibility", accessibilityEnabled)
                putBoolean("imeEnabled", imeEnabled)
                putBoolean("imeSelected", imeSelected)
                putBoolean("batteryUnrestricted", batteryUnrestricted)
                putInt("sdkInt", Build.VERSION.SDK_INT)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("GET_SETUP_STATUS_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun requestBatteryOptimizationExemption(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
                promise.resolve(true)
                return
            }
            val pm = reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
            if (pm?.isIgnoringBatteryOptimizations(reactContext.packageName) == true) {
                promise.resolve(true)
                return
            }
            val intent = Intent(
                Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                Uri.parse("package:${reactContext.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                reactContext.startActivity(intent)
            } catch (_: Exception) {
                val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                reactContext.startActivity(fallback)
            }
            promise.resolve(false)
        } catch (e: Exception) {
            promise.reject("BATTERY_OPT_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun openAppSettings(promise: Promise) {
        try {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:${reactContext.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("OPEN_SETTINGS_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun startGlobalAssistantService(promise: Promise) {
        try {
            val orbEnabled = reactContext.getSharedPreferences("kyvanta_dictation", 0)
                .getBoolean("global_orb_enabled", true)
            if (!orbEnabled || !Settings.canDrawOverlays(reactContext)) {
                promise.resolve(false)
                return
            }
            GlobalAssistantForegroundService.startIfPermitted(reactContext)
            GlobalAssistantOverlayService.getInstance(reactContext).show()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("START_GLOBAL_ASSISTANT_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun setGlobalOrbEnabled(enabled: Boolean, promise: Promise) {
        try {
            reactContext.getSharedPreferences("kyvanta_dictation", 0)
                .edit()
                .putBoolean("global_orb_enabled", enabled)
                .apply()

            if (!enabled) {
                GlobalAssistantOverlayService.getInstance(reactContext).hide()
                val stopIntent = Intent(reactContext, GlobalAssistantForegroundService::class.java).apply {
                    action = GlobalAssistantForegroundService.ACTION_STOP
                }
                runCatching { reactContext.startService(stopIntent) }
                promise.resolve(true)
                return
            }

            if (!Settings.canDrawOverlays(reactContext)) {
                promise.resolve(false)
                return
            }

            GlobalAssistantForegroundService.startIfPermitted(reactContext)
            GlobalAssistantOverlayService.getInstance(reactContext).show()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SET_GLOBAL_ORB_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun isGlobalOrbEnabled(promise: Promise) {
        try {
            val enabled = reactContext.getSharedPreferences("kyvanta_dictation", 0)
                .getBoolean("global_orb_enabled", true)
            promise.resolve(enabled)
        } catch (e: Exception) {
            promise.reject("IS_GLOBAL_ORB_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun testGlobalAssistant(promise: Promise) {
        try {
            if (!Settings.canDrawOverlays(reactContext)) {
                promise.reject("OVERLAY_PERMISSION_MISSING", "Grant overlay access first")
                return
            }
            GlobalAssistantForegroundService.startIfPermitted(reactContext)
            GlobalAssistantOverlayService.getInstance(reactContext).show()
            GlobalAssistantController.getInstance(reactContext).startAssistantSession()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("TEST_GLOBAL_ASSISTANT_ERROR", e.message, e)
        }
    }

    /**
     * 1-tap UPI / Banking Mode:
     * Programmatically disables any active Kyvanta AccessibilityServices via disableSelf()
     * and hides floating overlays so UPI Lite and banking apps do not block access.
     */
    @ReactMethod
    fun disableForBankingApps(promise: Promise) {
        try {
            val disabledDictation = DictationAccessibilityService.activeInstance?.disableService() ?: false
            val disabledAgent = runCatching {
                val clazz = Class.forName("expo.modules.agenttools.accessibility.AgentAccessibilityService")
                val companion = clazz.getField("Companion").get(null)
                val instance = companion?.javaClass?.getMethod("getInstance")?.invoke(companion)
                if (instance != null) {
                    (clazz.getMethod("disableService").invoke(instance) as? Boolean) ?: false
                } else {
                    false
                }
            }.getOrDefault(false)

            floatingOverlay.hide()
            GlobalAssistantOverlayService.getInstance(reactContext).hide()
            reactContext.getSharedPreferences("kyvanta_dictation", 0)
                .edit()
                .putBoolean("global_orb_enabled", false)
                .apply()
            val stopIntent = Intent(reactContext, GlobalAssistantForegroundService::class.java).apply {
                action = GlobalAssistantForegroundService.ACTION_STOP
            }
            runCatching { reactContext.startService(stopIntent) }

            val result = Arguments.createMap().apply {
                putBoolean("disabledDictationA11y", disabledDictation)
                putBoolean("disabledAgentA11y", disabledAgent)
                putBoolean("overlaysHidden", true)
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("BANKING_MODE_ERROR", e.message, e)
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
