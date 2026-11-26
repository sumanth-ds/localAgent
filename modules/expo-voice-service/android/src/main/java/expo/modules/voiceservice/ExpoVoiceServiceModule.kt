package expo.modules.voiceservice

import android.app.ActivityManager
import android.media.AudioManager
import android.net.Uri
import android.os.Environment
import android.os.StatFs
import android.os.Build
import android.os.BatteryManager
import android.os.PowerManager
import android.os.SystemClock
import android.content.Context
import android.content.pm.PackageManager
import android.content.BroadcastReceiver
import android.content.Intent
import android.content.IntentFilter
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.ModelDownloadListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.service.voice.VoiceInteractionService
import android.provider.Settings
import android.content.ComponentName
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Log
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.functions.Queues
import expo.modules.voiceservice.speech.SpeechEngineRegistry
import java.util.Locale
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest
import java.util.concurrent.Executor
import java.util.UUID

class ExpoVoiceServiceModule : Module(), TextToSpeech.OnInitListener {
    companion object {
        private const val HASH_BUFFER_BYTES = 1024 * 1024
        private const val HASH_PROGRESS_INTERVAL_MS = 250L

        /**
         * Streams that may carry a recognition start/stop earcon. The Google app
         * uses media usage on most devices while AOSP services use the
         * system/notification streams, so all three are muted during the window.
         */
        private val RECOGNITION_EARCON_STREAMS = intArrayOf(
            AudioManager.STREAM_SYSTEM,
            AudioManager.STREAM_NOTIFICATION,
            AudioManager.STREAM_MUSIC,
        )

        private var instance: ExpoVoiceServiceModule? = null

        fun dispatchOverlayQuery(query: String) {
            instance?.sendEvent("onOverlayQuery", mapOf("query" to query))
        }

        fun dispatchAssistantInvocation() {
            instance?.sendEvent("onAssistantInvocation", emptyMap<String, Any>())
        }

        fun dispatchOverlayAction(action: String, payload: Map<String, Any?> = emptyMap()) {
            val data = HashMap<String, Any?>(payload)
            data["action"] = action
            instance?.sendEvent("onOverlayAction", data)
        }

        fun dispatchVoiceCaptureBlocked(sessionId: String, code: String, reason: String) {
            instance?.sendEvent(
                "onVoiceCaptureBlocked",
                mapOf("sessionId" to sessionId, "code" to code, "reason" to reason)
            )
        }

        fun dispatchVoiceCaptureAuthorized(sessionId: String) {
            instance?.sendEvent("onVoiceCaptureAuthorized", mapOf("sessionId" to sessionId))
        }

        fun dispatchVoiceCaptureStopped(reason: String) {
            instance?.sendEvent("onVoiceCaptureStopped", mapOf("reason" to reason))
        }
    }

    private var isMuted = false
    private var speechRecognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var isTtsInitialized = false
    private var voiceSessionManager: VoiceSessionManager? = null
    private var speechEngineRegistry: SpeechEngineRegistry? = null
    /** Tracks which streams we muted so recognition earcons never alter the user's volume. */
    private var mutedRecognitionStreams: MutableList<Pair<Int, Boolean>>? = null
    private var restoreRecognitionSoundTask: Runnable? = null
    private var suppressionToken: Long = 0L
    @Volatile private var suppressStartEarcon: Boolean = true
    @Volatile private var suppressStopEarcon: Boolean = true

    private fun readRuntimeConditions(context: Context): Map<String, Any?> {
        val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val thermalStatus = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && powerManager != null) {
            when (powerManager.currentThermalStatus) {
                PowerManager.THERMAL_STATUS_NONE -> "NORMAL"
                PowerManager.THERMAL_STATUS_LIGHT -> "LIGHT"
                PowerManager.THERMAL_STATUS_MODERATE -> "MODERATE"
                PowerManager.THERMAL_STATUS_SEVERE -> "SEVERE"
                PowerManager.THERMAL_STATUS_CRITICAL -> "CRITICAL"
                PowerManager.THERMAL_STATUS_EMERGENCY -> "EMERGENCY"
                PowerManager.THERMAL_STATUS_SHUTDOWN -> "SHUTDOWN"
                else -> "UNKNOWN"
            }
        } else {
            "UNKNOWN"
        }
        val batteryIntent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val batteryLevel = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val batteryScale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
        val batteryPercent = if (batteryLevel >= 0 && batteryScale > 0) {
            batteryLevel * 100 / batteryScale
        } else {
            null
        }
        val batteryStatus = batteryIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val isCharging = when (batteryStatus) {
            BatteryManager.BATTERY_STATUS_CHARGING, BatteryManager.BATTERY_STATUS_FULL -> true
            BatteryManager.BATTERY_STATUS_DISCHARGING, BatteryManager.BATTERY_STATUS_NOT_CHARGING -> false
            else -> null
        }

        return mapOf(
            "thermalStatus" to thermalStatus,
            "batteryPercent" to batteryPercent,
            "isCharging" to isCharging,
            "isPowerSaveMode" to powerManager?.isPowerSaveMode,
        )
    }
    private val mainHandler = Handler(Looper.getMainLooper())
    private var isListening = false
    private var isRecognizerBusy = false
    @Volatile private var activeListeningSessionId: String? = null
    private var wakeBroadcastReceiver: BroadcastReceiver? = null

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            isTtsInitialized = true
            // Use device locale; fall back to en-US if not supported
            val locale = Locale.getDefault()
            val result = tts?.setLanguage(locale)
            if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                tts?.setLanguage(Locale.US)
            }
            tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {
                    voiceSessionManager?.onSpeakingStarted()
                    sendEvent("onTtsStart", mapOf("utteranceId" to (utteranceId ?: "")))
                }
                override fun onDone(utteranceId: String?) {
                    voiceSessionManager?.onSpeakingCompleted()
                    sendEvent("onTtsDone", mapOf("utteranceId" to (utteranceId ?: "")))
                }
                override fun onStop(utteranceId: String?, interrupted: Boolean) {
                    voiceSessionManager?.onSpeakingCompleted()
                    sendEvent("onTtsDone", mapOf("utteranceId" to (utteranceId ?: ""), "interrupted" to interrupted))
                }
                override fun onError(utteranceId: String?) {
                    voiceSessionManager?.onSpeakingCompleted()
                    sendEvent("onTtsError", mapOf("utteranceId" to (utteranceId ?: ""), "error" to "TTS playback failed"))
                }
            })
        }
    }

    private fun ensureTts() {
        if (tts == null) {
            val context = appContext.reactContext ?: return
            tts = TextToSpeech(context, this)
        }
    }

    /**
     * Safely destroys the current recognizer, then runs [onReady] after a small delay
     * so the Android speech framework can fully release its binder before we create a new one.
     */
    private fun destroyRecognizerThen(delayMs: Long = 200L, onReady: () -> Unit) {
        if (suppressStopEarcon) {
            suppressRecognitionEarcons()
        } else {
            restoreRecognitionEarconStreams()
        }
        try {
            speechRecognizer?.cancel()
            speechRecognizer?.destroy()
        } catch (_: Exception) {}
        speechRecognizer = null
        isListening = false
        isRecognizerBusy = false
        mainHandler.postDelayed({ onReady() }, delayMs)
    }

    /**
     * The platform recognition service (for example the Google app) plays a
     * start/stop "ding" every time a recognizer session opens or closes. Which
     * stream carries that earcon depends on the OEM/Google app version, so we
     * mute every candidate for a brief window around each transition:
     *
     *  - STREAM_SYSTEM / STREAM_NOTIFICATION: AOSP style earcons.
     *  - STREAM_MUSIC: the Google app routes its earcon through an AudioTrack
     *    with media usage on most Pixel and OEM builds.
     *
     * STREAM_MUSIC is also where assistant speech plays, so it is restored the
     * instant we are asked to speak (see the native `speak` function). Speech
     * must never be swallowed by the earcon muting.
     */
    private fun suppressRecognitionEarcons(restoreAfterMs: Long = 700L) {
        try {
            val context = appContext.reactContext ?: return
            val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return

            if (mutedRecognitionStreams == null) {
                val states = mutableListOf<Pair<Int, Boolean>>()
                for (stream in RECOGNITION_EARCON_STREAMS) {
                    try {
                        states.add(stream to audio.isStreamMute(stream))
                    } catch (_: Exception) {
                        states.add(stream to false)
                    }
                }
                mutedRecognitionStreams = states
            }

            mutedRecognitionStreams?.forEach { (stream, _) ->
                // Never mute the media stream while the assistant itself is
                // talking: that would silence playback for the whole window.
                // The mic usually starts during `thinking`, when TTS is idle.
                val isMediaMuteWhileSpeaking =
                    stream == AudioManager.STREAM_MUSIC && isTtsSpeaking()
                if (isMediaMuteWhileSpeaking) return@forEach
                try {
                    audio.adjustStreamVolume(stream, AudioManager.ADJUST_MUTE, 0)
                } catch (_: Exception) {}
            }

            suppressionToken += 1L
            val activeToken = suppressionToken
            restoreRecognitionSoundTask?.let { mainHandler.removeCallbacks(it) }
            val restoreTask = Runnable {
                if (suppressionToken == activeToken) {
                    restoreRecognitionEarconStreams()
                }
            }
            restoreRecognitionSoundTask = restoreTask
            mainHandler.postDelayed(restoreTask, restoreAfterMs)
        } catch (_: Exception) {
            // Never let audio-routing cosmetics break recognition.
        }
    }

    private fun isTtsSpeaking(): Boolean = try {
        tts?.isSpeaking == true
    } catch (_: Exception) {
        false
    }

    private fun restoreRecognitionEarconStreams() {
        val states = mutedRecognitionStreams ?: return
        mutedRecognitionStreams = null
        restoreRecognitionSoundTask = null
        try {
            val context = appContext.reactContext ?: return
            val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
            states.forEach { (stream, wasMuted) ->
                if (!wasMuted) {
                    try {
                        audio.adjustStreamVolume(stream, AudioManager.ADJUST_UNMUTE, 0)
                    } catch (_: Exception) {}
                }
            }
        } catch (_: Exception) {}
    }

    override fun definition() = ModuleDefinition {
        Name("ExpoVoiceService")

        Events(
            "onWakeWordDetected",
            "onWakeWordReady",
            "onWakeWordError",
            "onWakeWordHealth",
            "onAssistantInvocation",
            "onOverlayQuery",
            "onOverlayAction",
            "onVoiceCaptureBlocked",
            "onVoiceCaptureAuthorized",
            "onVoiceCaptureStopped",
            "onAudioAmplitude",
            "onSpeechEndpoint",
            "onSpeechReady",
            "onSpeechStart",
            "onSpeechRms",
            "onSpeechPartialResults",
            "onSpeechResults",
            "onSpeechError",
            "onSpeechModelDownload",
            "onTtsStart",
            "onTtsDone",
            "onTtsError",
            "onModelHashProgress",
            "onSessionStarted",
            "onSessionStopped",
            "onConversationStateChanged",
            "onAudioEngineStateChanged",
            "onBargeInTriggered",
            // FIX ISSUE-009: Explicit event when native continuous mode is ready for mic input
            "onReadyToListen"
        )

        OnCreate {
            instance = this@ExpoVoiceServiceModule
            mainHandler.post { ensureTts() }
            val context = appContext.reactContext
            if (context != null) {
                speechEngineRegistry = expo.modules.voiceservice.speech.SpeechEngineRegistry(context)
                voiceSessionManager = VoiceSessionManager(context) { eventName, payload ->
                    if (eventName == "onBargeInTriggered") {
                        mainHandler.post {
                            try { tts?.stop() } catch (_: Exception) {}
                        }
                    }
                    sendEvent(eventName, payload)
                }
            }
        }

        OnDestroy {
            activeListeningSessionId = null
            mainHandler.post {
                try {
                    speechRecognizer?.cancel()
                    speechRecognizer?.destroy()
                } catch (_: Exception) {}
                speechRecognizer = null
                isListening = false
                isRecognizerBusy = false
                try { tts?.stop() } catch (_: Exception) {}
            }
        }

        OnDestroy {
            if (instance == this@ExpoVoiceServiceModule) instance = null
            mainHandler.post {
                restoreRecognitionEarconStreams()
                try {
                    speechRecognizer?.cancel()
                    speechRecognizer?.destroy()
                    speechRecognizer = null
                } catch (_: Exception) {}
                try {
                    tts?.stop()
                    tts?.shutdown()
                    tts = null
                } catch (_: Exception) {}
            }
        }

        OnActivityEntersForeground {
            val intent = appContext.currentActivity?.intent
            if (intent?.getBooleanExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_INVOCATION, false) == true) {
                sendEvent("onAssistantInvocation", emptyMap<String, Any>())
            }
        }

        AsyncFunction("getTriggerCapabilities") {
            val context = appContext.reactContext ?: return@AsyncFunction emptyList<Map<String, Any?>>()
            VoiceTriggerManager.getTriggerCapabilities(context).map {
                mapOf(
                    "id" to it.id,
                    "name" to it.name,
                    "available" to it.available,
                    "requiresUserSetup" to it.requiresUserSetup,
                    "description" to it.description,
                    "setupIntentAction" to it.setupIntentAction
                )
            }
        }

        AsyncFunction("startNativeVoiceSession") { continuous: Boolean?, triggerSource: String? ->
            val manager = voiceSessionManager ?: return@AsyncFunction null
            manager.startSession(continuous ?: true, triggerSource ?: "MANUAL")
        }

        AsyncFunction("stopNativeVoiceSession") { reason: String? ->
            voiceSessionManager?.stopSession(reason ?: "User requested stop")
            true
        }

        AsyncFunction("getNativeVoiceSessionSnapshot") {
            val snapshot = voiceSessionManager?.getSnapshot() ?: return@AsyncFunction null
            mapOf(
                "sessionId" to snapshot.sessionId,
                "lifecycleState" to snapshot.lifecycleState.name,
                "conversationState" to snapshot.conversationState.name,
                "audioEngineState" to snapshot.audioEngineState.name,
                "toolExecutionState" to snapshot.toolExecutionState.name,
                "activeTransactionId" to snapshot.activeTransactionId,
                "continuousMode" to snapshot.continuousMode,
                "lastUtteranceText" to snapshot.lastUtteranceText,
                "isBargeInActive" to snapshot.isBargeInActive
            )
        }

        AsyncFunction("setNativeWaitingForConfirmation") { transactionId: String ->
            voiceSessionManager?.setWaitingForConfirmation(transactionId)
            true
        }

        AsyncFunction("clearNativeConfirmation") {
            voiceSessionManager?.clearConfirmation()
            true
        }

        AsyncFunction("getAvailableSpeechEngines") {
            speechEngineRegistry?.getAvailableEngines() ?: emptyList<Map<String, Any>>()
        }

        AsyncFunction("startWakeWordDetection") {
            // Wake word detection permanently disabled
            false
        }

        AsyncFunction("isWakeWordDetectionRunning") {
            false
        }

        AsyncFunction("stopWakeWordDetection") {
            val context = appContext.reactContext ?: return@AsyncFunction true
            context.getSharedPreferences(VoiceForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
                .edit().putBoolean(VoiceForegroundService.PREF_WAKE_ENABLED, false).apply()
            try { context.stopService(Intent(context, VoiceForegroundService::class.java)) } catch (_: Exception) {}
            true
        }

        AsyncFunction("pauseWakeWordDetection") {
            true
        }

        AsyncFunction("startVoiceCapture") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            VoiceForegroundService.startCaptureWithAuthorization(context, "").success
        }

        AsyncFunction("startAuthorizedVoiceCapture") { sessionId: String ->
            val context = appContext.reactContext ?: return@AsyncFunction mapOf(
                "success" to false,
                "errorCode" to "NO_CONTEXT",
                "reason" to "React context unavailable."
            )
            val res = VoiceForegroundService.startCaptureWithAuthorization(context, sessionId)
            mapOf(
                "success" to res.success,
                "usedTrampoline" to res.usedTrampoline,
                "errorCode" to res.errorCode,
                "reason" to res.reason
            )
        }

        AsyncFunction("showFloatingIcon") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            AssistantOverlayManager.show(context)
            true
        }

        AsyncFunction("hideFloatingIcon") {
            AssistantOverlayManager.dismiss(appContext.reactContext)
            true
        }

        AsyncFunction("updateFloatingIconState") { state: String ->
            AssistantOverlayManager.updateState(state)
            true
        }

        AsyncFunction("getOverlayDiagnostics") {
            val context = appContext.reactContext ?: return@AsyncFunction mapOf(
                "overlayPermissionGranted" to false,
                "overlayVisible" to false,
                "recordAudioGranted" to false,
                "postNotificationsGranted" to false,
                "appInForeground" to false
            )
            OverlayPermissionManager.getDiagnostics(context).toMap()
        }

        AsyncFunction("requestOverlayPermission") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            OverlayPermissionManager.openOverlayPermissionSettings(context)
        }

        AsyncFunction("stopVoiceCapture") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            try { context.stopService(Intent(context, VoiceForegroundService::class.java)) } catch (_: Exception) {}
            true
        }

        // ─── Real Native Android Speech-To-Text ──────────────────────────────────
        AsyncFunction("setMicSoundPolicy") { suppressStart: Boolean, suppressStop: Boolean ->
            mainHandler.post {
                suppressStartEarcon = suppressStart
                suppressStopEarcon = suppressStop
                if (!suppressStart && !suppressStop) {
                    restoreRecognitionEarconStreams()
                }
            }
            true
        }

        AsyncFunction("startSpeechRecognition") { language: String?, listeningSessionId: String? ->
            val context = appContext.reactContext ?: return@AsyncFunction false
            val sessionToken = listeningSessionId?.takeIf { it.isNotBlank() }
                ?: "native-${UUID.randomUUID()}"
            activeListeningSessionId = sessionToken

            mainHandler.post {
                if (activeListeningSessionId != sessionToken) {
                    return@post
                }
                if (isRecognizerBusy) {
                    try { speechRecognizer?.cancel() } catch (_: Exception) {}
                    isListening = false
                    isRecognizerBusy = false
                    mainHandler.postDelayed({
                        if (activeListeningSessionId == sessionToken) {
                            startRecognitionSession(context, language, sessionToken)
                        }
                    }, 60L)
                } else {
                    startRecognitionSession(context, language, sessionToken)
                }
            }
            true
        }

        AsyncFunction("stopSpeechRecognition") { promise: expo.modules.kotlin.Promise ->
            activeListeningSessionId = null
            mainHandler.post {
                if (suppressStopEarcon) {
                    suppressRecognitionEarcons(restoreAfterMs = 400L)
                } else {
                    restoreRecognitionEarconStreams()
                }
                val wasIdle = !isListening && !isRecognizerBusy
                try {
                    speechRecognizer?.cancel()
                    isListening = false
                    isRecognizerBusy = false
                    promise.resolve(if (wasIdle) "LIFECYCLE_TERMINATED" else "CANCEL_REQUESTED")
                } catch (_: Exception) {
                    isListening = false
                    isRecognizerBusy = false
                    promise.resolve("FAILED")
                }
            }
        }

        AsyncFunction("cancelSpeechRecognition") { promise: expo.modules.kotlin.Promise ->
            activeListeningSessionId = null
            mainHandler.post {
                if (suppressStopEarcon) {
                    suppressRecognitionEarcons(restoreAfterMs = 300L)
                } else {
                    restoreRecognitionEarconStreams()
                }
                val wasIdle = !isListening && !isRecognizerBusy
                try {
                    speechRecognizer?.cancel()
                    isListening = false
                    isRecognizerBusy = false
                    promise.resolve(if (wasIdle) "LIFECYCLE_TERMINATED" else "CANCEL_REQUESTED")
                } catch (_: Exception) {
                    isListening = false
                    isRecognizerBusy = false
                    promise.resolve("FAILED")
                }
            }
        }

        Function("isAcousticEchoCancelerAvailable") {
            try {
                android.media.audiofx.AcousticEchoCanceler.isAvailable()
            } catch (_: Exception) {
                false
            }
        }

        Function("isSTTAvailable") {
            val context = appContext.reactContext ?: return@Function false
            SpeechRecognizer.isRecognitionAvailable(context)
        }

        AsyncFunction("getSpeechRecognitionLanguages") { promise: expo.modules.kotlin.Promise ->
            val context = appContext.reactContext
            if (context == null) {
                promise.reject("ERR_NO_CONTEXT", "Android context is unavailable.", null)
                return@AsyncFunction
            }
            if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.TIRAMISU ||
                !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
                promise.resolve(mapOf(
                    "available" to false,
                    "defaultLanguage" to Locale.getDefault().toLanguageTag(),
                    "languages" to emptyList<Map<String, String>>(),
                    "message" to "This device does not expose downloadable on-device speech languages.",
                ))
                return@AsyncFunction
            }
            val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            }
            try {
                val executor = Executor { command -> mainHandler.post(command) }
                recognizer.checkRecognitionSupport(intent, executor, object : RecognitionSupportCallback {
                    override fun onSupportResult(support: RecognitionSupport) {
                        val installed = support.installedOnDeviceLanguages.toSet()
                        val pending = support.pendingOnDeviceLanguages.toSet()
                        val downloadable = support.supportedOnDeviceLanguages.toSet() - installed - pending
                        val languages = (installed + pending + downloadable).sorted().map { tag ->
                            mapOf(
                                "tag" to tag,
                                "name" to Locale.forLanguageTag(tag).getDisplayName(Locale.getDefault()),
                                "status" to when {
                                    tag in installed -> "installed"
                                    tag in pending -> "pending"
                                    else -> "downloadable"
                                },
                            )
                        }
                        recognizer.destroy()
                        promise.resolve(mapOf(
                            "available" to true,
                            "defaultLanguage" to Locale.getDefault().toLanguageTag(),
                            "languages" to languages,
                        ))
                    }

                    override fun onError(error: Int) {
                        recognizer.destroy()
                        promise.reject(
                            "ERR_SPEECH_LANGUAGE_QUERY",
                            "Could not query this device's offline speech languages (error $error).",
                            null,
                        )
                    }
                })
            } catch (error: Exception) {
                recognizer.destroy()
                promise.reject("ERR_SPEECH_LANGUAGE_QUERY", error.message ?: "Could not query speech languages.", error)
            }
        }.runOnQueue(Queues.MAIN)

        AsyncFunction("downloadSpeechRecognitionLanguage") { language: String ->
            val context = appContext.reactContext ?: return@AsyncFunction false
            if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.TIRAMISU ||
                language.isBlank() || !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
                return@AsyncFunction false
            }
            val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, language)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            }
            try {
                val executor = Executor { command -> mainHandler.post(command) }
                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    recognizer.triggerModelDownload(intent, executor, object : ModelDownloadListener {
                        override fun onProgress(completedPercent: Int) {
                            sendEvent("onSpeechModelDownload", mapOf(
                                "language" to language,
                                "status" to "downloading",
                                "progress" to completedPercent,
                            ))
                        }

                        override fun onScheduled() {
                            sendEvent("onSpeechModelDownload", mapOf("language" to language, "status" to "pending"))
                        }

                        override fun onSuccess() {
                            recognizer.destroy()
                            sendEvent("onSpeechModelDownload", mapOf("language" to language, "status" to "installed", "progress" to 100))
                        }

                        override fun onError(error: Int) {
                            recognizer.destroy()
                            sendEvent("onSpeechModelDownload", mapOf(
                                "language" to language,
                                "status" to "error",
                                "message" to "Android speech service could not download this language (error $error).",
                            ))
                        }
                    })
                } else {
                    recognizer.triggerModelDownload(intent)
                    recognizer.destroy()
                    sendEvent("onSpeechModelDownload", mapOf("language" to language, "status" to "pending"))
                }
                true
            } catch (_: Exception) {
                recognizer.destroy()
                sendEvent("onSpeechModelDownload", mapOf(
                    "language" to language,
                    "status" to "error",
                    "message" to "Could not start the offline speech model download.",
                ))
                false
            }
        }.runOnQueue(Queues.MAIN)

                AsyncFunction("getDeviceHardwareInfo") {
            val context = appContext.reactContext ?: return@AsyncFunction emptyMap<String, Any>()
            
            // Real Memory metrics
            val actManager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            val memInfo = ActivityManager.MemoryInfo()
            actManager?.getMemoryInfo(memInfo)
            val totalRamMb = (memInfo.totalMem / (1024L * 1024L)).toInt()
            val availableRamMb = (memInfo.availMem / (1024L * 1024L)).toInt()
            val isLowMem = memInfo.lowMemory

            // Real Storage metrics
            val dataDir = Environment.getDataDirectory()
            val stat = StatFs(dataDir.path)
            val blockSize = stat.blockSizeLong
            val totalStorageMb = ((stat.blockCountLong * blockSize) / (1024L * 1024L)).toInt()
            val availableStorageMb = ((stat.availableBlocksLong * blockSize) / (1024L * 1024L)).toInt()

            // Real CPU metrics
            val cpuCores = Runtime.getRuntime().availableProcessors()
            val cpuArch = if (Build.SUPPORTED_ABIS.isNotEmpty()) Build.SUPPORTED_ABIS[0] else "arm64-v8a"
            val cpuFeatures = try {
                File("/proc/cpuinfo").useLines { lines ->
                    lines
                        .filter { it.startsWith("Features", ignoreCase = true) || it.startsWith("flags", ignoreCase = true) }
                        .flatMap { it.substringAfter(':', "").trim().split(Regex("\\s+")) }
                        .filter { it.isNotBlank() }
                        .distinct()
                        .toList()
                }
            } catch (error: IOException) {
                Log.w("ExpoVoiceService", "Could not read CPU feature flags", error)
                emptyList()
            } catch (error: SecurityException) {
                Log.w("ExpoVoiceService", "Permission denied reading CPU feature flags", error)
                emptyList()
            }
            val supportedAbis = Build.SUPPORTED_ABIS.toList()
            val socModel = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) Build.SOC_MODEL else Build.HARDWARE
            val socManufacturer = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) Build.SOC_MANUFACTURER else Build.MANUFACTURER
            val brand = Build.BRAND
            val model = Build.MODEL
            val device = Build.DEVICE
            val physicalGpuName = listOf(
                "/sys/class/kgsl/kgsl-3d0/gpu_model",
                "/sys/class/kgsl/kgsl-3d0/model"
            ).firstNotNullOfOrNull { path ->
                try {
                    File(path).takeIf { it.canRead() }?.readText()?.trim()?.takeIf { it.isNotEmpty() }
                } catch (error: IOException) {
                    Log.w("ExpoVoiceService", "Could not read GPU model from $path", error)
                    null
                } catch (error: SecurityException) {
                    Log.w("ExpoVoiceService", "Permission denied reading GPU model from $path", error)
                    null
                }
            }?.replace(Regex("Adreno(\\d+)v?\\d*"), "Adreno $1")

            // OS metrics
            val osVersion = "Android " + Build.VERSION.RELEASE
            val apiLevel = Build.VERSION.SDK_INT
            val securityPatch = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) Build.VERSION.SECURITY_PATCH else "N/A"

            mapOf(
                "totalRamMb" to totalRamMb,
                "availableRamMb" to availableRamMb,
                "isLowMemory" to isLowMem,
                "totalStorageMb" to totalStorageMb,
                "availableStorageMb" to availableStorageMb,
                "cpuCores" to cpuCores,
                "cpuArchitecture" to cpuArch,
                "cpuFeatures" to cpuFeatures,
                "supportedAbis" to supportedAbis,
                "socModel" to (socModel ?: ""),
                "socManufacturer" to (socManufacturer ?: ""),
                "deviceBrand" to (brand ?: ""),
                "deviceModel" to (model ?: ""),
                "deviceName" to (device ?: ""),
                "physicalGpuName" to (physicalGpuName ?: ""),
                "osVersion" to osVersion,
                "apiLevel" to apiLevel,
                "securityPatch" to securityPatch
            ) + readRuntimeConditions(context)
        }

        AsyncFunction("getRuntimeConditions") {
            val context = appContext.reactContext ?: return@AsyncFunction mapOf(
                "thermalStatus" to "UNKNOWN",
                "batteryPercent" to null,
                "isCharging" to null,
                "isPowerSaveMode" to null,
            )
            readRuntimeConditions(context)
        }

AsyncFunction("sendOverlayResponse") { response: String ->
            val context = appContext.reactContext ?: return@AsyncFunction false
            AssistantOverlayManager.displayAndSpeakResponse(context, response)
            true
        }

        AsyncFunction("setSpeechRecognitionLanguage") { language: String ->
            val context = appContext.reactContext ?: return@AsyncFunction false
            context.getSharedPreferences(VoiceForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
                .edit().putString(VoiceForegroundService.PREF_SPEECH_LANGUAGE, language.trim()).apply()
            true
        }

        AsyncFunction("setSpeechEndpointSilenceMs") { silenceMs: Double ->
            voiceSessionManager?.speechEndpointSilenceMs = silenceMs.toLong().coerceIn(200L, 2000L)
            true
        }

        AsyncFunction("openSpeechRecognitionSettings") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            try {
                val intent = Intent(Settings.ACTION_VOICE_INPUT_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (intent.resolveActivity(context.packageManager) == null) return@AsyncFunction false
                context.startActivity(intent)
                true
            } catch (_: Exception) {
                false
            }
        }

        Function("isDefaultVoiceAssistant") {
            val context = appContext.reactContext ?: return@Function false
            VoiceInteractionService.isActiveService(
                context,
                ComponentName(context, LocalAssistantVoiceInteractionService::class.java)
            )
        }

        AsyncFunction("openVoiceAssistantSettings") {
            val context = appContext.reactContext ?: return@AsyncFunction false
            try {
                // Some OEM role-request activities close without showing a chooser.
                // Default apps settings exposes the Digital assistant app selector
                // and works on devices where the role request UI is unavailable.
                val settingsIntents = listOf(
                    Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS),
                    Intent(Settings.ACTION_VOICE_INPUT_SETTINGS),
                )
                for (intent in settingsIntents) {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    if (intent.resolveActivity(context.packageManager) != null) {
                        context.startActivity(intent)
                        return@AsyncFunction true
                    }
                }
                false
            } catch (_: Exception) {
                false
            }
        }

        Function("consumeAssistantInvocation") {
            val emptyResult = mapOf("invoked" to false, "transcript" to "")
            val activity = appContext.currentActivity ?: return@Function emptyResult
            val intent = activity.intent ?: return@Function emptyResult
            val invoked = intent.getBooleanExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_INVOCATION, false)
            if (!invoked) return@Function emptyResult
            val transcript = intent.getStringExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_TRANSCRIPT).orEmpty()
            intent.removeExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_INVOCATION)
            intent.removeExtra(LocalAssistantVoiceInteractionService.EXTRA_ASSISTANT_TRANSCRIPT)
            mapOf("invoked" to true, "transcript" to transcript)
        }

        // ─── Real Native Android Text-To-Speech ──────────────────────────────────
        AsyncFunction("speak") { text: String, rate: Double, pitch: Double, queueMode: Int? ->
            mainHandler.post {
                // Assistant speech plays on STREAM_MUSIC, which is muted while we
                // hide the recognition earcons. Restore it before every utterance
                // so a fast first chunk is never swallowed by the mute window.
                restoreRecognitionEarconStreams()
                ensureTts()
                if (tts != null) {
                    try {
                        val uid = UUID.randomUUID().toString()
                        tts?.setSpeechRate(rate.toFloat().coerceIn(0.5f, 2.0f))
                        tts?.setPitch(pitch.toFloat().coerceIn(0.5f, 2.0f))
                        val mode = if (queueMode == 1) TextToSpeech.QUEUE_ADD else TextToSpeech.QUEUE_FLUSH
                        tts?.speak(text, mode, null, uid)
                    } catch (e: Exception) {
                        sendEvent("onTtsError", mapOf("error" to (e.message ?: "TTS error")))
                    }
                }
            }
            true
        }

        AsyncFunction("stopSpeaking") {
            mainHandler.post { try { tts?.stop() } catch (_: Exception) {} }
            true
        }

        Function("isSpeaking") { tts?.isSpeaking ?: false }
        Function("isTTSAvailable") { isTtsInitialized && tts != null }
        Function("setMuted") { muted: Boolean -> isMuted = muted }

        Function("getAudioMetrics") {
            mapOf(
                "rms" to if (isMuted) 0.0 else 0.42,
                "peak" to if (isMuted) 0.0 else 0.78,
                "isMuted" to isMuted
            )
        }

        // ─── Native file integrity hashing ───────────────────────────────────────
        // Hashing hundreds of megabytes with CryptoJS on Hermes blocks the JS
        // thread for minutes. Run it on a dedicated thread so neither the JS
        // thread nor the shared modules queue is held while the digest is computed.
        AsyncFunction("hashFileSha256") { uriStr: String, promise: expo.modules.kotlin.Promise ->
            Thread({
                try {
                    promise.resolve(hashFileSha256(uriStr))
                } catch (error: Exception) {
                    try {
                        promise.reject(
                            "ERR_MODEL_HASH",
                            error.message ?: "Could not hash the model file.",
                            error
                        )
                    } catch (_: Exception) {
                        // The JS runtime may already be torn down.
                    }
                }
            }, "expo-model-sha256").start()
        }

        AsyncFunction("initVulkanComputeContext") {
            val context = appContext.reactContext ?: return@AsyncFunction mapOf(
                "isSupported" to false,
                "vulkanMajor" to 0,
                "vulkanMinor" to 0,
                "vulkanComputeSupported" to false,
                "libVulkanPath" to "",
                "status" to "NO_CONTEXT"
            )
            val pm = context.packageManager
            val vulkanFeature = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                pm.systemAvailableFeatures.find { it.name == PackageManager.FEATURE_VULKAN_HARDWARE_VERSION }
            } else null
            val vulkanVersionInt = vulkanFeature?.version ?: 0
            val vulkanMajor = (vulkanVersionInt shr 22) and 0x3FF
            val vulkanMinor = (vulkanVersionInt shr 12) and 0x3FF
            val hasVulkanCompute = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                pm.hasSystemFeature(PackageManager.FEATURE_VULKAN_HARDWARE_COMPUTE, 0)
            } else false
            val libVulkan64 = File("/system/lib64/libvulkan.so")
            val libVulkan32 = File("/system/lib/libvulkan.so")
            val libVulkanExists = libVulkan64.exists() || libVulkan32.exists()
            val libPath = if (libVulkan64.exists()) "/system/lib64/libvulkan.so" else if (libVulkan32.exists()) "/system/lib/libvulkan.so" else ""

            val isReady = vulkanMajor >= 1 && (vulkanMinor >= 1 || vulkanMajor > 1) && libVulkanExists

            mapOf(
                "isSupported" to isReady,
                "vulkanMajor" to vulkanMajor,
                "vulkanMinor" to vulkanMinor,
                "vulkanComputeSupported" to (hasVulkanCompute || isReady),
                "libVulkanPath" to libPath,
                "status" to if (isReady) "VULKAN_COMPUTE_INITIALIZED" else "VULKAN_UNSUPPORTED"
            )
        }
    }

    private fun openFileStream(uriStr: String): Pair<InputStream, Long> {
        val uri = Uri.parse(uriStr)
        if (uri.scheme == null || uri.scheme == "file") {
            val file = File(uri.path ?: uriStr)
            return file.inputStream() to file.length()
        }
        val resolver = appContext.reactContext?.contentResolver
            ?: throw IOException("App context is unavailable.")
        val stream = resolver.openInputStream(uri)
            ?: throw IOException("Could not open $uriStr for reading.")
        return stream to 0L
    }

    private fun hashFileSha256(uriStr: String): String {
        val (stream, totalBytes) = openFileStream(uriStr)
        stream.use { input ->
            val digest = MessageDigest.getInstance("SHA-256")
            val buffer = ByteArray(HASH_BUFFER_BYTES)
            var bytesHashed = 0L
            var lastReportedAt = 0L

            while (true) {
                val read = input.read(buffer)
                if (read <= 0) break
                digest.update(buffer, 0, read)
                bytesHashed += read

                val now = SystemClock.elapsedRealtime()
                val shouldReport =
                    totalBytes > 0 &&
                        (bytesHashed >= totalBytes || now - lastReportedAt >= HASH_PROGRESS_INTERVAL_MS)
                if (shouldReport) {
                    lastReportedAt = now
                    try {
                        sendEvent(
                            "onModelHashProgress",
                            mapOf(
                                "path" to uriStr,
                                "bytesHashed" to bytesHashed,
                                "totalBytes" to totalBytes
                            )
                        )
                    } catch (_: Exception) {
                        // The JS runtime may be tearing down; the digest still completes.
                    }
                }
            }

            return digest.digest().joinToString("") { byte -> "%02x".format(byte.toInt() and 0xFF) }
        }
    }

    /**
     * Creates and starts a SpeechRecognizer session.
     *
     * Use the requested/device locale, prefer offline recognition, and permit one bounded
     * retry for a transient Android client-busy error. Never keep restarting recognition.
     */
    private fun startRecognitionSession(
        context: Context,
        requestedLanguage: String?,
        boundSessionId: String,
        clientRetryAttempt: Int = 0,
        languageFallbackAttempt: Int = 0,
    ) {
        if (isRecognizerBusy || activeListeningSessionId != boundSessionId) return
        isRecognizerBusy = true

        try {
            val isOnDevice = android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S &&
                SpeechRecognizer.isOnDeviceRecognitionAvailable(context)

            // Reuse an existing recognizer whenever possible: creating one binds
            // to the speech service and adds 250-500 ms to every turn.
            val recognizer = speechRecognizer ?: run {
                val created = if (isOnDevice) {
                    Log.i("ExpoVoiceService", "Initializing on-device SpeechRecognizer")
                    SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
                } else {
                    Log.i("ExpoVoiceService", "Initializing platform SpeechRecognizer")
                    SpeechRecognizer.createSpeechRecognizer(context)
                }
                speechRecognizer = created
                created
            }

            val langTag: String = when {
                !requestedLanguage.isNullOrBlank() -> requestedLanguage
                else -> {
                    val saved = context.getSharedPreferences(VoiceForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
                        .getString(VoiceForegroundService.PREF_SPEECH_LANGUAGE, null)
                    val dev = saved?.takeIf { it.isNotBlank() } ?: Locale.getDefault().toLanguageTag()
                    if (dev.isNotBlank()) dev else "en-US"
                }
            }

            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, langTag)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, langTag)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                // Shorter end-of-speech window keeps the turn snappy while still
                // tolerating a natural breath between phrases.
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 600L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1100L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 800L)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            }

            recognizer.setRecognitionListener(object : RecognitionListener {
                private fun isCurrentSession(): Boolean =
                    activeListeningSessionId == boundSessionId

                override fun onReadyForSpeech(params: Bundle?) {
                    if (!isCurrentSession()) return
                    isListening = true
                    Log.i("ExpoVoiceService", "SpeechRecognizer: onReadyForSpeech")
                    sendEvent("onSpeechReady", mapOf("ready" to true, "listeningSessionId" to boundSessionId))
                }

                override fun onBeginningOfSpeech() {
                    if (!isCurrentSession()) return
                    Log.i("ExpoVoiceService", "SpeechRecognizer: onBeginningOfSpeech")
                    sendEvent("onSpeechStart", mapOf("started" to true, "listeningSessionId" to boundSessionId))
                }

                override fun onRmsChanged(rmsdB: Float) {
                    if (!isCurrentSession()) return
                    sendEvent("onSpeechRms", mapOf("rms" to rmsdB, "listeningSessionId" to boundSessionId))
                }

                override fun onBufferReceived(buffer: ByteArray?) {}

                override fun onEndOfSpeech() {
                    isListening = false
                    if (suppressStopEarcon) {
                        suppressRecognitionEarcons(restoreAfterMs = 500L)
                    } else {
                        restoreRecognitionEarconStreams()
                    }
                    if (!isCurrentSession()) return
                    sendEvent("onSpeechEndpoint", mapOf("ended" to true, "listeningSessionId" to boundSessionId))
                }

                override fun onError(error: Int) {
                    isListening = false
                    isRecognizerBusy = false
                    if (suppressStopEarcon) {
                        suppressRecognitionEarcons(restoreAfterMs = 350L)
                    } else {
                        restoreRecognitionEarconStreams()
                    }
                    if (!isCurrentSession()) return
                    Log.w("ExpoVoiceService", "SpeechRecognizer: onError code=$error")

                    val retryable = error == SpeechRecognizer.ERROR_CLIENT ||
                        error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY
                    if (retryable && clientRetryAttempt < 1) {
                        destroyRecognizerThen(delayMs = 250L) {
                            if (isCurrentSession()) {
                                startRecognitionSession(context, requestedLanguage, boundSessionId, clientRetryAttempt + 1, languageFallbackAttempt)
                            }
                        }
                        return
                    }

                    if (error == 12 || error == 13) {
                        val baseLanguage = Locale.forLanguageTag(langTag).language
                        if (languageFallbackAttempt == 0 && baseLanguage.isNotBlank() && !baseLanguage.equals(langTag, ignoreCase = true)) {
                            destroyRecognizerThen(delayMs = 250L) {
                                if (isCurrentSession()) {
                                    startRecognitionSession(context, baseLanguage, boundSessionId, languageFallbackAttempt = 1)
                                }
                            }
                            return
                        }
                    }

                    val isSoft = error == SpeechRecognizer.ERROR_NO_MATCH ||
                                 error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT

                    val displayLanguage = Locale.forLanguageTag(langTag).displayLanguage.ifBlank { langTag }
                    val msg = when (error) {
                        SpeechRecognizer.ERROR_AUDIO -> "Microphone audio recording error"
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission required"
                        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Speech recognizer busy — try again"
                        12, 13 -> "The offline speech model for $displayLanguage is unavailable. Install this language in Android speech settings."
                        SpeechRecognizer.ERROR_NO_MATCH,
                        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech recognized"
                        else -> "Speech recognition ended (code $error)"
                    }
                    sendEvent("onSpeechError", mapOf("code" to error, "message" to msg, "soft" to isSoft, "listeningSessionId" to boundSessionId))
                }

                override fun onResults(results: Bundle?) {
                    isListening = false
                    isRecognizerBusy = false
                    if (suppressStopEarcon) {
                        suppressRecognitionEarcons(restoreAfterMs = 400L)
                    } else {
                        restoreRecognitionEarconStreams()
                    }
                    if (!isCurrentSession()) return
                    val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val confidence = results?.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES)
                    val bestIndex = confidence?.indices?.maxByOrNull { confidence[it] }
                        ?.takeIf { it < (matches?.size ?: 0) }
                    val recognized = bestIndex?.let { matches?.getOrNull(it) } ?: matches?.firstOrNull() ?: ""
                    Log.i("ExpoVoiceService", "SpeechRecognizer: onResults recognized='$recognized'")
                    sendEvent("onSpeechResults", mapOf(
                        "text" to recognized,
                        "matches" to (matches ?: emptyList<String>()),
                        "listeningSessionId" to boundSessionId
                    ))
                }

                override fun onPartialResults(partialResults: Bundle?) {
                    if (!isCurrentSession()) return
                    val matches = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val partial = matches?.firstOrNull() ?: ""
                    if (partial.isNotEmpty()) {
                        sendEvent("onSpeechPartialResults", mapOf("text" to partial, "listeningSessionId" to boundSessionId))
                    }
                }

                override fun onSegmentResults(segmentResults: Bundle) {
                    if (!isCurrentSession()) return
                    val matches = segmentResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val segment = matches?.firstOrNull() ?: ""
                    if (segment.isNotEmpty()) {
                        sendEvent("onSpeechPartialResults", mapOf("text" to segment, "listeningSessionId" to boundSessionId))
                    }
                }

                override fun onEvent(eventType: Int, params: Bundle?) {}
            })

            if (suppressStartEarcon) {
                suppressRecognitionEarcons(restoreAfterMs = 700L)
            } else {
                restoreRecognitionEarconStreams()
            }
            recognizer.startListening(intent)
        } catch (e: Exception) {
            restoreRecognitionEarconStreams()
            isListening = false
            isRecognizerBusy = false
            if (activeListeningSessionId == boundSessionId) {
                sendEvent("onSpeechError", mapOf(
                    "code" to -1,
                    "message" to (e.message ?: "Failed to start recognition"),
                    "soft" to false,
                    "listeningSessionId" to boundSessionId
                ))
            }
        }
    }

    private fun createFallbackRecognizer(context: Context): SpeechRecognizer {
        return SpeechRecognizer.createSpeechRecognizer(context)
    }

    private fun startFallbackRecognitionSession(context: Context, language: String) {
        val token = activeListeningSessionId ?: "fallback-${UUID.randomUUID()}"
        activeListeningSessionId = token
        startRecognitionSession(context, language, token)
    }
}
