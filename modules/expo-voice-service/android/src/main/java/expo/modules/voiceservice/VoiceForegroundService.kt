package expo.modules.voiceservice

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat

/**
 * On-device Foreground Service for active voice sessions.
 * Wake-word detection is removed: the service only runs during explicit user-activated
 * voice sessions to keep audio capture alive without unauthorized background microphone access.
 */
class VoiceForegroundService : Service() {
    companion object {
        const val CHANNEL_ID = "voice_agent_persistent_channel"
        const val NOTIFICATION_ID = 2001

        const val EXTRA_ERROR = "error"
        const val EXTRA_ACTION = "service_action"

        const val ACTION_START_CAPTURE = "start_voice_capture"
        const val ACTION_START_WAKE = "start_wake_detection"
        const val ACTION_STOP = "stop_wake_detection"
        const val PREFS_NAME = "local_agent_voice"
        const val PREF_WAKE_ENABLED = "wake_word_enabled"
        const val PREF_SPEECH_LANGUAGE = "speech_recognition_language"

        private const val TAG = "LocalAgentVoice"

        @Volatile private var wakeEngine: AlwaysOnVoiceEngine? = null
        @Volatile private var wakeThread: Thread? = null

        fun isWakeDetectionRunning(): Boolean = wakeEngine?.isActive() ?: false

        fun getHealthState(): String = wakeEngine?.getHealthState()?.name ?: AudioHealthState.MIC_OK.name

        @Synchronized
        fun startWakeDetection(context: Context) {
            if (wakeThread != null && wakeThread?.isAlive == true) {
                return
            }
            if (wakeEngine == null) {
                wakeEngine = AlwaysOnVoiceEngine(
                    context = context.applicationContext,
                    assets = context.assets,
                    onWakeDetected = { telemetry ->
                        android.util.Log.i(TAG, "Wake word detected: backend=${telemetry.backend} confidence=${telemetry.verifierConfidence}")
                        ExpoVoiceServiceModule.dispatchAssistantInvocation()
                    },
                    onError = { error ->
                        android.util.Log.e(TAG, "AlwaysOnVoiceEngine error: $error")
                    }
                )
            }
            val started = wakeEngine?.start() ?: false
            if (started) {
                wakeThread = Thread({
                    android.util.Log.i(TAG, "Always-on wake detection loop started")
                    try {
                        while (!Thread.currentThread().isInterrupted && wakeEngine?.isActive() == true) {
                            val keepRunning = wakeEngine?.processCycle() ?: false
                            if (!keepRunning) {
                                break
                            }
                        }
                    } catch (e: Exception) {
                        android.util.Log.e(TAG, "Wake detection loop interrupted/failed: ${e.message}", e)
                    } finally {
                        android.util.Log.i(TAG, "Always-on wake detection loop exited")
                    }
                }, "AlwaysOnVoiceDetector").apply {
                    priority = Thread.NORM_PRIORITY + 1
                    start()
                }
            }
        }

        @Synchronized
        fun stopWakeDetection() {
            wakeThread?.interrupt()
            wakeThread = null
            wakeEngine?.stop()
            wakeEngine = null
        }
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        android.util.Log.i(TAG, "VoiceForegroundService command: ${intent?.action ?: "restart"}")
        
        if (intent == null || intent.action == ACTION_STOP || intent.getStringExtra(EXTRA_ACTION) == ACTION_STOP) {
            stopWakeDetection()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf(startId)
            return START_NOT_STICKY
        }

        if (intent.action == ACTION_START_CAPTURE) {
            startForegroundCompat(buildNotification())
            // FIX ISSUE-013: Use START_REDELIVER_INTENT so Android re-delivers the capture
            // intent if the service is killed under memory pressure during an active session.
            // START_NOT_STICKY silently dropped sessions with no recovery path.
            return START_REDELIVER_INTENT
        }

        if (intent.action == ACTION_START_WAKE) {
            startWakeDetection(this)
            startForegroundCompat(buildNotification())
            return START_STICKY
        }

        // For any other unexpected intent, cleanly shutdown
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf(startId)
        return START_NOT_STICKY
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

    private fun buildNotification(): Notification {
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
            .setContentText("Voice session active")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentIntent(contentIntent)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setShowWhen(false)
            .addAction(android.R.drawable.ic_media_pause, "Stop", stopPendingIntent)
            .build()
    }

    override fun onDestroy() {
        stopWakeDetection()
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, "Voice Assistant", NotificationManager.IMPORTANCE_MIN).apply {
                description = "Active voice conversation session"
                setShowBadge(false)
                enableLights(false)
                enableVibration(false)
                lockscreenVisibility = Notification.VISIBILITY_SECRET
            }
            getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
        }
    }
}
