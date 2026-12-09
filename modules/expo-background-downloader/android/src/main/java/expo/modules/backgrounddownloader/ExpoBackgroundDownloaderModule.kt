package expo.modules.backgrounddownloader

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * JS bridge for the resumable foreground download queue. The heavy lifting lives
 * in [DownloadRegistry] and [DownloadService] so screens can poll lightweight
 * snapshots without owning a network task.
 */
class ExpoBackgroundDownloaderModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context is unavailable")

  override fun definition() = ModuleDefinition {
    Name("ExpoBackgroundDownloader")

    AsyncFunction("isSupported") { true }

    AsyncFunction("enqueue") { id: String, url: String, fileName: String, relativeDirectory: String, title: String, description: String, expectedBytes: Double ->
      DownloadRegistry.ensureLoaded(context)
      DownloadRegistry.enqueue(
        context,
        id,
        url,
        fileName,
        relativeDirectory,
        title,
        description,
        expectedBytes.toLong(),
        useWorkManager = false,
      )
      startService(DownloadService.ACTION_START, id)
      id
    }

    AsyncFunction("enqueueWorkManager") { id: String, url: String, fileName: String, relativeDirectory: String, title: String, description: String, expectedBytes: Double, requiresUnmetered: Boolean ->
      DownloadRegistry.ensureLoaded(context)
      DownloadRegistry.enqueue(
        context,
        id,
        url,
        fileName,
        relativeDirectory,
        title,
        description,
        expectedBytes.toLong(),
        useWorkManager = true,
        requiresUnmetered = requiresUnmetered,
      )
      id
    }

    AsyncFunction("query") { id: String ->
      DownloadRegistry.ensureLoaded(context)
      snapshotBundle(DownloadRegistry.snapshot(id))
    }

    AsyncFunction("list") {
      DownloadRegistry.ensureLoaded(context)
      DownloadRegistry.all().map { snapshotBundle(it) }
    }

    AsyncFunction("pause") { id: String ->
      DownloadRegistry.ensureLoaded(context)
      DownloadRegistry.pause(context, id)
      stopServiceIfIdle()
    }

    AsyncFunction("resume") { id: String ->
      DownloadRegistry.ensureLoaded(context)
      // A resume must start the service so the process survives backgrounding.
      startService(DownloadService.ACTION_RESUME, id)
      DownloadRegistry.resume(context, id)
    }

    AsyncFunction("cancel") { id: String ->
      DownloadRegistry.ensureLoaded(context)
      DownloadRegistry.cancel(context, id)
      stopServiceIfIdle()
    }

    AsyncFunction("remove") { id: String ->
      DownloadRegistry.ensureLoaded(context)
      DownloadRegistry.remove(context, id)
      stopServiceIfIdle()
    }
  }

  private fun snapshotBundle(job: DownloadJob?): Bundle {
    if (job == null) {
      return Bundle().apply {
        putString("id", "")
        putString("status", "unknown")
        putDouble("bytesDownloaded", 0.0)
        putDouble("totalBytes", 0.0)
        putString("localUri", null)
        putString("error", "The download record is no longer available.")
      }
    }

    return Bundle().apply {
      putString("id", job.id)
      putString("status", job.status.value)
      putDouble("bytesDownloaded", job.bytesDownloaded.toDouble())
      putDouble("totalBytes", job.totalBytes.toDouble())
      putString("localUri", job.localUri)
      putString("error", job.error)
    }
  }

  private fun stopServiceIfIdle() {
    if (DownloadRegistry.activeCount() > 0) return
    // Leave a quiet notification-free state once nothing is transferring.
    try {
      context.stopService(Intent(context, DownloadService::class.java))
    } catch (error: Exception) {
      android.util.Log.w("BackgroundDownloader", "Could not stop download service", error)
    }
  }

  private fun startService(action: String, jobId: String) {
    val intent = Intent(context, DownloadService::class.java)
      .setAction(action)
      .putExtra(DownloadService.EXTRA_JOB_ID, jobId)
    try {
      ContextCompat.startForegroundService(context, intent)
    } catch (error: Exception) {
      // Android 12+ can refuse a foreground-service start from the background.
      // The registry state still updates, so the next in-app action recovers.
      android.util.Log.w("BackgroundDownloader", "Could not start download service", error)
    }
  }
}
