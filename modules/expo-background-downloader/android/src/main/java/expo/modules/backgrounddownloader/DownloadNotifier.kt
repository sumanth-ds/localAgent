package expo.modules.backgrounddownloader

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import kotlin.math.max

/** Builds the single aggregate progress notification for every active transfer. */
internal object DownloadNotifier {
  const val CHANNEL_ID = "background-downloads"
  const val NOTIFICATION_ID = 7401
  private const val RESULT_NOTIFICATION_ID = 7402

  fun update(context: Context, jobs: List<DownloadJob>) {
    val active = jobs.filter {
      it.status == DownloadStatus.DOWNLOADING || it.status == DownloadStatus.QUEUED
    }
    if (active.isEmpty()) return
    post(context, NOTIFICATION_ID, build(context, jobs, ongoing = true))
  }

  fun showResult(context: Context, jobs: List<DownloadJob>) {
    if (jobs.isEmpty()) return
    post(context, RESULT_NOTIFICATION_ID, build(context, jobs, ongoing = false))
  }

  fun clear(context: Context) {
    NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
    NotificationManagerCompat.from(context).cancel(RESULT_NOTIFICATION_ID)
  }

  private fun post(context: Context, id: Int, notification: Notification) {
    try {
      ensureChannel(context)
      NotificationManagerCompat.from(context).notify(id, notification)
    } catch (_: SecurityException) {
      // Android 13+ can deny POST_NOTIFICATIONS; downloads still continue.
    } catch (_: Exception) {
      // Notification rendering must never break a transfer.
    }
  }

  fun build(
    context: Context,
    jobs: List<DownloadJob>,
    ongoing: Boolean,
  ): Notification {
    // startForeground() rejects notifications whose channel does not exist yet.
    // Create it here so the service can enter the foreground on the very first
    // download (and after the user clears app data).
    ensureChannel(context)

    val active = jobs.filter {
      it.status == DownloadStatus.DOWNLOADING || it.status == DownloadStatus.QUEUED
    }
    val paused = jobs.filter { it.status == DownloadStatus.PAUSED }
    val failed = jobs.filter { it.status == DownloadStatus.FAILED }

    val downloaded = active.sumOf { max(0L, it.bytesDownloaded) }
    val total = active.sumOf { max(0L, it.totalBytes) }
    val percent = if (total > 0L) ((downloaded * 100L) / total).toInt().coerceIn(0, 100) else 0

    val title = when {
      active.isNotEmpty() -> "Downloading ${active.size} item${if (active.size == 1) "" else "s"}"
      paused.isNotEmpty() -> "Downloads paused"
      failed.isNotEmpty() -> "Download failed"
      else -> "Downloads complete"
    }

    val text = when {
      active.isNotEmpty() -> "${formatBytes(downloaded)} of ${formatBytes(total)} · $percent%"
      paused.isNotEmpty() -> "Tap to resume • ${formatBytes(paused.sumOf { it.bytesDownloaded })} saved"
      failed.isNotEmpty() -> failed.first().error ?: "A download could not be completed."
      else -> "Your files are ready."
    }

    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_sys_download)
      .setContentTitle(title)
      .setContentText(text)
      .setContentIntent(launchIntent(context))
      .setOnlyAlertOnce(true)
      .setOngoing(ongoing)
      .setAutoCancel(!ongoing)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)

    if (active.isNotEmpty()) {
      builder.setProgress(1000, (percent * 10).coerceIn(0, 1000), total <= 0L)
      builder.addAction(0, "Pause all", serviceIntent(context, DownloadService.ACTION_PAUSE_ALL))
      builder.addAction(0, "Cancel all", serviceIntent(context, DownloadService.ACTION_CANCEL_ALL))
    } else if (paused.isNotEmpty()) {
      builder.addAction(0, "Resume all", serviceIntent(context, DownloadService.ACTION_RESUME_ALL))
      builder.addAction(0, "Cancel all", serviceIntent(context, DownloadService.ACTION_CANCEL_ALL))
    }

    return builder.build()
  }

  fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return

    manager.createNotificationChannel(
      NotificationChannel(
        CHANNEL_ID,
        "Background downloads",
        NotificationManager.IMPORTANCE_LOW,
      ).apply {
        description = "Progress for model and voice downloads"
        setShowBadge(false)
      },
    )
  }

  private fun launchIntent(context: Context): PendingIntent? {
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    intent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(
      context,
      0,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun serviceIntent(context: Context, action: String): PendingIntent {
    val intent = Intent(context, DownloadService::class.java).setAction(action)
    return PendingIntent.getService(
      context,
      action.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun formatBytes(bytes: Long): String {
    if (bytes <= 0L) return "0 B"
    val units = arrayOf("B", "KB", "MB", "GB")
    var value = bytes.toDouble()
    var unit = 0
    while (value >= 1024.0 && unit < units.lastIndex) {
      value /= 1024.0
      unit += 1
    }
    return if (unit == 0) "${value.toInt()} ${units[unit]}" else String.format("%.1f %s", value, units[unit])
  }
}
