package com.localagent.dictation

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import com.facebook.react.ReactApplication
import com.localagent.MainActivity
import com.localagent.R

/**
 * GlobalAssistantForegroundService — keeps the Kyvanta Global Assistant Orb
 * and headless React Native bridge alive even when MainActivity is closed or
 * swiped away from Recents.
 */
class GlobalAssistantForegroundService : Service() {

    companion object {
        private const val TAG = "GlobalAssistantFGS"
        private const val CHANNEL_ID = "kyvanta_global_assistant_channel"
        private const val NOTIF_ID = 9405
        const val ACTION_START = "com.localagent.action.START_GLOBAL_ASSISTANT"
        const val ACTION_STOP = "com.localagent.action.STOP_GLOBAL_ASSISTANT"

        fun startIfPermitted(context: Context) {
            val orbEnabled = context.getSharedPreferences("kyvanta_dictation", 0)
                .getBoolean("global_orb_enabled", true)
            if (!orbEnabled || !Settings.canDrawOverlays(context)) return
            val intent = Intent(context, GlobalAssistantForegroundService::class.java).apply {
                action = ACTION_START
            }
            runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(intent)
                } else {
                    context.startService(intent)
                }
            }.onFailure { e ->
                Log.w(TAG, "Unable to start GlobalAssistantFGS: ${e.message}")
            }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            GlobalAssistantOverlayService.getInstance(this).hide()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE)
            } else {
                @Suppress("DEPRECATION")
                stopForeground(true)
            }
            stopSelf()
            return START_NOT_STICKY
        }

        val notification = buildNotification()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                    NOTIF_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                )
            } else {
                startForeground(NOTIF_ID, notification)
            }
        } catch (e: Exception) {
            Log.w(TAG, "startForeground failed: ${e.message}")
        }

        if (Settings.canDrawOverlays(this)) {
            GlobalAssistantOverlayService.getInstance(this).show()
            warmHeadlessReactHost()
        }

        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        val orbEnabled = getSharedPreferences("kyvanta_dictation", 0)
            .getBoolean("global_orb_enabled", true)
        if (!orbEnabled || !Settings.canDrawOverlays(this)) return
        // Re-schedule immediate service restart if the user swipes MainActivity from Recents
        runCatching {
            val restartIntent = Intent(applicationContext, GlobalAssistantForegroundService::class.java).apply {
                action = ACTION_START
            }
            val pi = PendingIntent.getService(
                applicationContext,
                9406,
                restartIntent,
                PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_IMMUTABLE
            )
            val am = getSystemService(Context.ALARM_SERVICE) as? AlarmManager
            am?.set(
                AlarmManager.ELAPSED_REALTIME,
                SystemClock.elapsedRealtime() + 500L,
                pi
            )
        }
    }

    private fun warmHeadlessReactHost() {
        Handler(Looper.getMainLooper()).post {
            runCatching {
                val reactApp = applicationContext as? ReactApplication ?: return@runCatching
                reactApp.reactHost?.start()
            }.onFailure { e ->
                Log.w(TAG, "Headless reactHost warmup note: ${e.message}")
            }
        }
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = getSystemService(NotificationManager::class.java) ?: return
        if (nm.getNotificationChannel(CHANNEL_ID) != null) return
        val ch = NotificationChannel(
            CHANNEL_ID,
            "Kyvanta Global Assistant",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Keeps the floating Global Voice Assistant orb ready across apps"
            setShowBadge(false)
            setSound(null, null)
        }
        nm.createNotificationChannel(ch)
    }

    private fun buildNotification(): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        val pi = PendingIntent.getActivity(
            this,
            9407,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        return builder
            .setContentTitle("Kyvanta Global Assistant")
            .setContentText("Floating orb active across apps")
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentIntent(pi)
            .setOngoing(true)
            .build()
    }
}
