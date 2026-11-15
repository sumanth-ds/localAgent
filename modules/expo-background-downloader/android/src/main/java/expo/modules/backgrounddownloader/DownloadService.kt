package expo.modules.backgrounddownloader

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat

/**
 * Foreground anchor for the transfer queue. It keeps the process alive while a
 * model/voice download is running and offers aggregate pause/resume/cancel
 * actions from the notification shade.
 */
class DownloadService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    DownloadRegistry.ensureLoaded(this)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    DownloadRegistry.ensureLoaded(this)
    DownloadNotifier.ensureChannel(this)
    val jobId = intent?.getStringExtra(EXTRA_JOB_ID)

    try {
      when (intent?.action) {
        ACTION_START, ACTION_RESUME -> jobId?.let { DownloadRegistry.start(this, it) }
        ACTION_PAUSE -> jobId?.let { DownloadRegistry.pause(this, it) }
        ACTION_CANCEL -> jobId?.let { DownloadRegistry.cancel(this, it) }
        ACTION_PAUSE_ALL -> DownloadRegistry.pauseAll(this)
        ACTION_RESUME_ALL -> DownloadRegistry.resumeAll(this)
        ACTION_CANCEL_ALL -> DownloadRegistry.cancelAll(this)
        null -> DownloadRegistry.resumeInterrupted(this)
      }
    } catch (error: Exception) {
      android.util.Log.w("BackgroundDownloader", "Download action failed", error)
    }

    if (!ensureForeground()) {
      stopSelf()
      return START_NOT_STICKY
    }

    if (DownloadRegistry.activeCount() == 0) {
      stopSelf()
      return START_NOT_STICKY
    }

    return START_STICKY
  }

  override fun onDestroy() {
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }

  private fun ensureForeground(): Boolean {
    return try {
      val notification = DownloadNotifier.build(this, DownloadRegistry.all(), ongoing = true)
      val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
      } else {
        0
      }
      ServiceCompat.startForeground(this, DownloadNotifier.NOTIFICATION_ID, notification, type)
      true
    } catch (error: Exception) {
      // A failing notification must never take the whole app down; the worker
      // can still be resumed from the UI on the next launch.
      android.util.Log.e("BackgroundDownloader", "Could not enter foreground", error)
      false
    }
  }

  companion object {
    const val EXTRA_JOB_ID = "jobId"
    const val ACTION_START = "expo.modules.backgrounddownloader.START"
    const val ACTION_RESUME = "expo.modules.backgrounddownloader.RESUME"
    const val ACTION_PAUSE = "expo.modules.backgrounddownloader.PAUSE"
    const val ACTION_CANCEL = "expo.modules.backgrounddownloader.CANCEL"
    const val ACTION_PAUSE_ALL = "expo.modules.backgrounddownloader.PAUSE_ALL"
    const val ACTION_RESUME_ALL = "expo.modules.backgrounddownloader.RESUME_ALL"
    const val ACTION_CANCEL_ALL = "expo.modules.backgrounddownloader.CANCEL_ALL"

    fun onJobFinished(context: Context) {
      if (DownloadRegistry.activeCount() > 0) {
        DownloadNotifier.update(context, DownloadRegistry.all())
        return
      }

      DownloadNotifier.showResult(context, DownloadRegistry.all())
      context.stopService(Intent(context, DownloadService::class.java))
    }
  }
}
