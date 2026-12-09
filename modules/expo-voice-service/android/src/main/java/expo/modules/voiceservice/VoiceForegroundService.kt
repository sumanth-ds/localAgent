package expo.modules.voiceservice

import android.app.ForegroundServiceStartNotAllowedException
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

data class CaptureStartResult(
    val success: Boolean,
    val usedTrampoline: Boolean = false,
    val errorCode: String? = null,
    val reason: String? = null
)

/**
 * On-device Foreground Service for active voice sessions.
 * Wake-word detection is permanently retired: the service runs only during explicit
 * user-activated voice sessions and enforces Android 14+ microphone FGS authorization.
 */
class VoiceForegroundService : Service() {
    companion object {
        const val CHANNEL_ID = "voice_agent_persistent_channel"
        const val NOTIFICATION_ID = 2001

        const val EXTRA_ACTION = "service_action"
        const val EXTRA_SESSION_ID = "session_id"

        const val ACTION_START_CAPTURE = "start_voice_capture"
        const val ACTION_STOP = "stop_voice_capture"
        const val PREFS_NAME = "local_agent_voice"
        const val PREF_WAKE_ENABLED = "wake_word_enabled"
        const val PREF_SPEECH_LANGUAGE = "speech_recognition_language"

        private const val TAG = "LocalAgentVoice"

        @Volatile
        private var activeCaptureSessionId: String? = null

        @Volatile
        private var isRunning: Boolean = false

        fun isCaptureServiceRunning(): Boolean = isRunning

        fun getHealthState(): String = AudioHealthState.MIC_OK.name

        /**
         * Authorizes and starts microphone foreground capture.
         * Distinguishes background FGS restrictions from while-in-use microphone eligibility
         * and falls back to a genuinely visible VoiceCaptureTrampolineActivity when needed.
         */
        @Synchronized
        fun startCaptureWithAuthorization(context: Context, sessionId: String): CaptureStartResult {
            val effectiveSessionId = sessionId.ifBlank { "session_${System.currentTimeMillis()}" }

            if (isRunning && activeCaptureSessionId == effectiveSessionId) {
                return CaptureStartResult(success = true)
            }

            if (!OverlayPermissionManager.hasRecordAudioPermission(context)) {
                return CaptureStartResult(
                    success = false,
                    errorCode = "RECORD_AUDIO_MISSING",
                    reason = "Microphone permission is not granted."
                )
            }

            if (OverlayPermissionManager.isAppInForeground(context)) {
                val direct = startForegroundCaptureDirect(context, effectiveSessionId)
                if (direct.success) {
                    return direct
                }
            }

            // App is backgrounded or direct FGS start was rejected: launch visible foreground Activity
            return try {
                val trampolineIntent = Intent(context, VoiceCaptureTrampolineActivity::class.java).apply {
                    putExtra(VoiceCaptureTrampolineActivity.EXTRA_SESSION_ID, effectiveSessionId)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                }
                context.startActivity(trampolineIntent)
                CaptureStartResult(success = true, usedTrampoline = true)
            } catch (e: ActivityNotFoundException) {
                Log.e(TAG, "Trampoline activity missing", e)
                CaptureStartResult(
                    success = false,
                    errorCode = "TRAMPOLINE_NOT_FOUND",
                    reason = "Voice capture fallback activity is unavailable."
                )
            } catch (e: SecurityException) {
                Log.e(TAG, "Background activity launch blocked by OS/OEM", e)
                CaptureStartResult(
                    success = false,
                    errorCode = "BACKGROUND_ACTIVITY_BLOCKED",
                    reason = "Android blocked opening voice capture from the background. Open Kyvanta to speak."
                )
            } catch (e: Exception) {
                Log.e(TAG, "Failed to launch trampoline activity", e)
                CaptureStartResult(
                    success = false,
                    errorCode = "CAPTURE_START_FAILED",
                    reason = e.message ?: "Unable to start voice capture."
                )
            }
        }

        internal fun startForegroundCaptureDirect(context: Context, sessionId: String): CaptureStartResult {
            if (!OverlayPermissionManager.hasRecordAudioPermission(context)) {
                return CaptureStartResult(
                    success = false,
                    errorCode = "RECORD_AUDIO_MISSING",
                    reason = "Microphone permission is not granted."
                )
            }
            return try {
                val intent = Intent(context, VoiceForegroundService::class.java).apply {
                    action = ACTION_START_CAPTURE
                    putExtra(EXTRA_SESSION_ID, sessionId)
                }
                ContextCompat.startForegroundService(context, intent)
                activeCaptureSessionId = sessionId
                CaptureStartResult(success = true)
            } catch (e: Exception) {
                val isFgsBlocked = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                    e is ForegroundServiceStartNotAllowedException
                val code = when {
                    isFgsBlocked -> "FGS_START_NOT_ALLOWED"
                    e is SecurityException -> "MIC_SECURITY_EXCEPTION"
                    else -> "FGS_START_FAILED"
                }
                Log.w(TAG, "Direct FGS start failed ($code): ${e.message}")
                CaptureStartResult(
                    success = false,
                    errorCode = code,
                    reason = e.message ?: "Foreground service start failed."
                )
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        Log.i(TAG, "VoiceForegroundService command: ${intent?.action ?: "restart"}")

        if (intent == null || intent.action == ACTION_STOP || intent.getStringExtra(EXTRA_ACTION) == ACTION_STOP) {
            isRunning = false
            activeCaptureSessionId = null
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf(startId)
            return START_NOT_STICKY
        }

        if (intent.action == ACTION_START_CAPTURE) {
            val sessionId = intent.getStringExtra(EXTRA_SESSION_ID) ?: ""
            if (!OverlayPermissionManager.hasRecordAudioPermission(this)) {
                Log.w(TAG, "Stopping VoiceForegroundService: RECORD_AUDIO missing")
                ExpoVoiceServiceModule.dispatchVoiceCaptureBlocked(
                    sessionId = sessionId,
                    code = "RECORD_AUDIO_MISSING",
                    reason = "Microphone permission was revoked."
                )
                stopSelf(startId)
                return START_NOT_STICKY
            }
            val started = startForegroundCompat(buildNotification(), sessionId)
            if (!started) {
                stopSelf(startId)
                return START_NOT_STICKY
            }
            isRunning = true
            activeCaptureSessionId = sessionId.ifBlank { activeCaptureSessionId }
            return START_REDELIVER_INTENT
        }

        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf(startId)
        return START_NOT_STICKY
    }

    private fun startForegroundCompat(notification: Notification, sessionId: String): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
            true
        } catch (e: SecurityException) {
            Log.e(TAG, "SecurityException starting microphone FGS", e)
            ExpoVoiceServiceModule.dispatchVoiceCaptureBlocked(
                sessionId = sessionId,
                code = "MIC_SECURITY_EXCEPTION",
                reason = e.message ?: "Microphone access denied by system."
            )
            false
        } catch (e: Exception) {
            Log.e(TAG, "Error starting microphone FGS: ${e.message}", e)
            ExpoVoiceServiceModule.dispatchVoiceCaptureBlocked(
                sessionId = sessionId,
                code = "FGS_START_FAILED",
                reason = e.message ?: "Foreground service failed to start."
            )
            false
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
            .setContentTitle("Kyvanta")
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
        val wasRunning = isRunning
        isRunning = false
        activeCaptureSessionId = null
        if (wasRunning) {
            ExpoVoiceServiceModule.dispatchVoiceCaptureStopped("SERVICE_DESTROYED")
        }
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, "Kyvanta Voice", NotificationManager.IMPORTANCE_MIN).apply {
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
