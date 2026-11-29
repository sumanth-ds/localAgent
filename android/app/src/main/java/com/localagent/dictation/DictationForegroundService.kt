package com.localagent.dictation

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat

/**
 * DictationForegroundService — Android foreground service required for microphone access
 * on Android 14+ when the app is not in the foreground.
 *
 * This service must be started from an explicit user interaction (e.g. the floating mic tap)
 * while the app is eligible (foreground or recently foreground).
 *
 * On Android 14 (API 34)+:
 *   - foregroundServiceType="microphone" is required in the manifest.
 *   - The service must be started via startForegroundService() within the interaction deadline.
 *   - The service must call startForeground() within 5 seconds of creation.
 */
class DictationForegroundService : Service() {

    companion object {
        private const val TAG = "DictationFgService"
        private const val NOTIFICATION_ID = 7331
        private const val CHANNEL_ID = "kyvanta_dictation_channel"
        const val ACTION_START = "com.localagent.dictation.ACTION_START"
        const val ACTION_STOP = "com.localagent.dictation.ACTION_STOP"
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                startForeground(
                    NOTIFICATION_ID,
                    buildNotification(),
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                )
            } else {
                startForeground(NOTIFICATION_ID, buildNotification())
            }
            Log.i(TAG, "Dictation foreground service started")
        } catch (e: SecurityException) {
            // Android 14+ (targetSdk 34+) restricts starting FGS_TYPE_MICROPHONE from background
            // unless an eligible exemption is active. Do not crash — stop the FGS cleanly.
            Log.w(TAG, "Cannot promote to microphone FGS from background: ${e.message}")
            stopSelf()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start foreground notification: ${e.message}")
            stopSelf()
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                Log.i(TAG, "ACTION_START received")
                // DictationSessionManager.startDictation() is called by the overlay/bridge
            }
            ACTION_STOP -> {
                Log.i(TAG, "ACTION_STOP received")
                DictationSessionManager.getInstance(this) {}.stopDictation()
                stopSelf()
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        super.onDestroy()
        Log.i(TAG, "Dictation foreground service destroyed")
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun buildNotification(): Notification {
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Kyvanta — Listening")
            .setContentText("Tap to stop dictation")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Kyvanta Dictation",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Shows when Kyvanta is transcribing your speech"
                setShowBadge(false)
            }
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(channel)
        }
    }
}
