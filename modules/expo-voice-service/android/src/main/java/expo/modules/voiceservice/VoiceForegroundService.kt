package expo.modules.voiceservice

import android.app.ActivityManager
import android.app.ActivityOptions
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioRecord
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.Process as AndroidProcess
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import java.util.concurrent.atomic.AtomicLong

/**
 * On-device production-grade Always-On Voice Foreground Service.
 * Runs continuous low-latency wake phrase detection with auto-recovery, background persistence, and instant handoff.
 */
class VoiceForegroundService : Service() {
    companion object {
        const val CHANNEL_ID = "voice_agent_persistent_channel"
        const val NOTIFICATION_ID = 2001
        const val DETECTED_NOTIFICATION_ID = 2002
        const val ACTION_WAKE_DETECTED = "com.localagent.action.WAKE_WORD_DETECTED"
        const val ACTION_WAKE_READY = "com.localagent.action.WAKE_WORD_READY"
        const val ACTION_WAKE_ERROR = "com.localagent.action.WAKE_WORD_ERROR"
        const val ACTION_WAKE_HEALTH = "com.localagent.action.WAKE_HEALTH"

        const val EXTRA_ERROR = "error"
        const val EXTRA_ACTION = "service_action"
        const val EXTRA_HEALTH_STATE = "health_state"
        const val EXTRA_LATENCY_MS = "latency_ms"
        const val EXTRA_NOISE_PROFILE = "noise_profile"
        const val EXTRA_ENERGY_LEVEL = "energy_level"
        const val EXTRA_CONFIDENCE = "confidence"

        const val ACTION_START_WAKE = "start_wake_detection"
        const val ACTION_START_CAPTURE = "start_voice_capture"
        const val ACTION_PAUSE_WAKE = "pause_wake_detection"
        const val ACTION_STOP = "stop_wake_detection"
        const val PREFS_NAME = "local_agent_voice"
        const val PREF_WAKE_ENABLED = "wake_word_enabled"
        const val PREF_SPEECH_LANGUAGE = "speech_recognition_language"

        private const val TAG = "LocalAgentWake"

        @Volatile private var activeEngine: AlwaysOnVoiceEngine? = null
        @Volatile private var activeAudioRecord: AudioRecord? = null
        @Volatile private var lastAudioReadUptimeMs = 0L
        @Volatile private var isDetectorActive = false

        fun isWakeDetectionRunning(): Boolean {
            if (isDetectorActive) return true
            val engine = activeEngine
            if (engine?.isActive() == true) return true
            val record = activeAudioRecord ?: engine?.getActiveAudioRecord()
            val lastRead = if (lastAudioReadUptimeMs > 0L) lastAudioReadUptimeMs else (engine?.getLastReadUptimeMs() ?: 0L)
            return record?.recordingState == AudioRecord.RECORDSTATE_RECORDING &&
                (SystemClock.elapsedRealtime() - lastRead) < 15_000
        }

        fun getHealthState(): String = activeEngine?.getHealthState()?.name ?: AudioHealthState.UNHEALTHY.name

        fun startWakeDetection(context: Context) {
            try {
                androidx.core.content.ContextCompat.startForegroundService(
                    context,
                    Intent(context, VoiceForegroundService::class.java).setAction(ACTION_START_WAKE)
                )
            } catch (e: Exception) {
                android.util.Log.e(TAG, "Cannot start foreground service: ${e.message}")
            }
        }
    }

    private val detectorGeneration = AtomicLong(0)
    @Volatile private var activeGeneration = 0L
    @Volatile private var detectorThread: Thread? = null
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        android.util.Log.i(TAG, "Service command: ${intent?.action ?: "restart"}")
        if (intent?.action == ACTION_PAUSE_WAKE) {
            stopDetector()
            return START_STICKY
        }
        if (intent?.getStringExtra(EXTRA_ACTION) == ACTION_STOP) {
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit().putBoolean(PREF_WAKE_ENABLED, false).apply()
            stopDetector()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf(startId)
            return START_NOT_STICKY
        }

        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        if (intent?.action == ACTION_START_WAKE) prefs.edit().putBoolean(PREF_WAKE_ENABLED, true).apply()
        val wakeMode = intent?.action == ACTION_START_WAKE ||
            (intent == null && prefs.getBoolean(PREF_WAKE_ENABLED, false))
        if (!wakeMode) {
            stopDetector()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf(startId)
            return START_NOT_STICKY
        }
        startForegroundCompat(buildNotification(wakeMode))
        startDetector(startId)
        return START_STICKY
    }

    private fun startDetector(startId: Int) {
        val existingThread = detectorThread
        if (existingThread?.isAlive == true) {
            if (activeEngine?.isActive() == true || isWakeDetectionRunning()) {
                sendBroadcast(Intent(ACTION_WAKE_READY).setPackage(packageName))
                return
            }
            try {
                existingThread.join(400)
            } catch (_: Exception) {}
        }

        val generation = detectorGeneration.incrementAndGet()
        activeGeneration = generation
        isDetectorActive = true
        try {
            if (wakeLock == null) {
                wakeLock = (getSystemService(POWER_SERVICE) as PowerManager).newWakeLock(
                    PowerManager.PARTIAL_WAKE_LOCK,
                    "LocalAgent:WakeWord"
                ).also { it.acquire(10 * 60 * 1000L) }
            }
            detectorThread = Thread({ detectWakePhrase(startId, generation) }, "LocalAgent-KWS").also {
                it.priority = Thread.NORM_PRIORITY - 1
                it.start()
            }
        } catch (error: Exception) {
            activeGeneration = 0L
            reportError(error.message ?: "Could not start the on-device wake phrase detector")
        }
    }

    private fun startForegroundCompat(notification: Notification) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        } catch (e: Exception) {
            android.util.Log.e(TAG, "Error starting foreground service: ${e.message}", e)
        }
    }

    private fun buildNotification(wakeMode: Boolean): Notification {
        val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val contentIntent = launchIntent?.let {
            PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
        val stopIntent = Intent(this, VoiceForegroundService::class.java).putExtra(EXTRA_ACTION, ACTION_STOP)
        val stopPendingIntent = PendingIntent.getService(
            this, 1, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Voice Assistant")
            .setContentText(if (wakeMode) "Hey Agent is active on-device" else "Voice session active")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentIntent(contentIntent)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setShowWhen(false)
            .apply { if (wakeMode) addAction(android.R.drawable.ic_media_pause, "Stop", stopPendingIntent) }
            .build()
    }

    private fun detectWakePhrase(serviceStartId: Int, generation: Long) {
        AndroidProcess.setThreadPriority(AndroidProcess.THREAD_PRIORITY_AUDIO)
        var detectedTelemetry: WakeDiagnosticTelemetry? = null

        val engine = AlwaysOnVoiceEngine(
            context = applicationContext,
            assets = assets,
            config = WakeConfig(),
            onWakeDetected = { telemetry ->
                detectedTelemetry = telemetry
            },
            onStateChanged = { state ->
                android.util.Log.i(TAG, "Voice engine state: $state")
            },
            onHealthChanged = { health ->
                android.util.Log.i(TAG, "Voice engine health: $health")
                try {
                    sendBroadcast(
                        Intent(ACTION_WAKE_HEALTH)
                            .setPackage(packageName)
                            .putExtra(EXTRA_HEALTH_STATE, health.name)
                    )
                } catch (_: Exception) {}
            },
            onError = { err ->
                reportError(err)
            }
        )
        activeEngine = engine

        try {
            val started = engine.start()
            if (!started) {
                reportError("Could not initialize Always-On Voice Engine")
                stopSelf(serviceStartId)
                return
            }

            activeAudioRecord = engine.getActiveAudioRecord()
            lastAudioReadUptimeMs = SystemClock.elapsedRealtime()

            android.util.Log.i(TAG, "Always-on wake detector ready; broadcast ACTION_WAKE_READY (gen=$generation)")
            sendBroadcast(Intent(ACTION_WAKE_READY).setPackage(packageName))

            while (activeGeneration == generation && !Thread.currentThread().isInterrupted && detectedTelemetry == null) {
                lastAudioReadUptimeMs = SystemClock.elapsedRealtime()
                val continueLoop = engine.processCycle()
                if (!continueLoop) {
                    android.util.Log.i(TAG, "processCycle returned false, exiting loop (gen=$generation)")
                    break
                }
            }
            android.util.Log.i(TAG, "Exited wake loop: activeGen=$activeGeneration thisGen=$generation interrupted=${Thread.currentThread().isInterrupted} wake=${detectedTelemetry != null}")
        } catch (error: Exception) {
            android.util.Log.e(TAG, "Wake detector encountered an exception", error)
            if (activeGeneration == generation) reportError(error.message ?: "Wake phrase detector failed")
        } finally {
            engine.stop()
            if (activeEngine === engine) {
                activeEngine = null
            }
            activeAudioRecord = null
            if (detectorThread === Thread.currentThread()) {
                detectorThread = null
                if (activeGeneration == generation) activeGeneration = 0L
                releaseWakeLock()
            }
        }

        val finalTelemetry = detectedTelemetry
        if (finalTelemetry != null) {
            val appVisible = isAppVisible()
            android.util.Log.i(TAG, "Wake handoff; appVisible=$appVisible, latency=${finalTelemetry.detectionLatencyMs}ms, noise=${finalTelemetry.noiseProfile}")
            val wakeIntent = Intent(ACTION_WAKE_DETECTED).apply {
                setPackage(packageName)
                putExtra(EXTRA_LATENCY_MS, finalTelemetry.detectionLatencyMs)
                putExtra(EXTRA_NOISE_PROFILE, finalTelemetry.noiseProfile)
                putExtra(EXTRA_ENERGY_LEVEL, finalTelemetry.energyLevel)
                putExtra(EXTRA_CONFIDENCE, finalTelemetry.verifierConfidence)
            }
            sendBroadcast(wakeIntent)

            // Unified Voice Experience:
            // When in the background, show the floating Siri-style overlay at the screen itself!
            // When already in the app, redirect to the primary Voice Mode screen.
            if (!appVisible) {
                // Ensure audio hardware is fully released by adding a 200ms settling buffer before SpeechRecognizer attaches
                Handler(Looper.getMainLooper()).postDelayed({
                    android.util.Log.i(TAG, "Wake detected in background -> showing Siri bottom overlay at screen itself")
                    AssistantOverlayManager.show(applicationContext)
                }, 200)
            } else {
                try {
                    LocalAssistantVoiceInteractionService.launchMainActivity(applicationContext)
                } catch (e: Exception) {
                    android.util.Log.w(TAG, "Could not bring MainActivity to voice tab: ${e.message}")
                }
            }

            // Keep foreground service ALIVE so Android OS does not kill process or block wake re-arming!
            startForegroundCompat(buildNotification(wakeMode = false))
        }
    }

    private fun reportError(message: String) {
        try {
            sendBroadcast(Intent(ACTION_WAKE_ERROR).setPackage(packageName).putExtra(EXTRA_ERROR, message))
        } catch (_: Exception) {}
    }

    private fun isAppVisible(): Boolean {
        val activityManager = getSystemService(ACTIVITY_SERVICE) as? ActivityManager ?: return false
        return activityManager.runningAppProcesses
            ?.firstOrNull { it.pid == AndroidProcess.myPid() }
            ?.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
    }

    private fun isSystemAssistantSelected(): Boolean = try {
        android.service.voice.VoiceInteractionService.isActiveService(
            this,
            ComponentName(this, LocalAssistantVoiceInteractionService::class.java),
        )
    } catch (_: Exception) { false }

    private fun stopDetector() {
        isDetectorActive = false
        activeGeneration = 0L
        activeEngine?.stop()
        activeAudioRecord = null
        val thread = detectorThread
        thread?.interrupt()
        if (thread !== Thread.currentThread()) {
            try { thread?.join(1_500) } catch (_: InterruptedException) { Thread.currentThread().interrupt() }
        }
        if (thread?.isAlive != true) detectorThread = null
        releaseWakeLock()
    }

    private fun releaseWakeLock() {
        try { if (wakeLock?.isHeld == true) wakeLock?.release() } catch (_: Exception) {}
        wakeLock = null
    }

    override fun onDestroy() {
        stopDetector()
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, "Voice Assistant", NotificationManager.IMPORTANCE_MIN).apply {
                description = "On-device wake phrase detection"
                setShowBadge(false)
                enableLights(false)
                enableVibration(false)
                lockscreenVisibility = Notification.VISIBILITY_SECRET
            }
            getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
        }
    }
}
