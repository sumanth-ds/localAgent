package expo.modules.apkupdater

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.Settings
import androidx.core.content.FileProvider
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * Downloads the signed release APK through Android's system DownloadManager so the
 * transfer keeps running while the app is backgrounded or swiped away, and exposes
 * real byte progress instead of a synthetic timeline.
 */
class ExpoApkUpdaterModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context is unavailable")

  private val downloadManager: DownloadManager
    get() = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager

  private val preferences: android.content.SharedPreferences
    get() = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)

  override fun definition() = ModuleDefinition {
    Name("ExpoApkUpdater")

    AsyncFunction("isSupported") { true }

    AsyncFunction("enqueue") { url: String, fileName: String, title: String, description: String ->
      val safeName = sanitizeFileName(fileName)
      val downloadsDir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir
      val destination = File(downloadsDir, safeName)
      if (destination.exists()) {
        destination.delete()
      }

      val request = DownloadManager.Request(Uri.parse(url))
        .setTitle(title)
        .setDescription(description)
        .setMimeType(APK_MIME)
        .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
        .setAllowedOverMetered(true)
        .setAllowedOverRoaming(false)
        .setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, safeName)

      downloadManager.enqueue(request).also { downloadId ->
        preferences.edit().putString(fileKey(downloadId), safeName).apply()
      }
    }

    AsyncFunction("query") { downloadId: Long -> query(downloadId) }

    AsyncFunction("cancel") { downloadId: Long ->
      val existing = resolveDownloadedFile(downloadId)
      downloadManager.remove(downloadId)
      if (existing != null && existing.exists()) {
        existing.delete()
      }
      preferences.edit().remove(fileKey(downloadId)).apply()
      true
    }

    AsyncFunction("install") { downloadId: Long -> install(downloadId) }

    AsyncFunction("canInstallPackages") { canInstallPackages() }

    AsyncFunction("openInstallPermissionSettings") { openInstallPermissionSettings() }
  }

  private fun query(downloadId: Long): Bundle {
    val cursor = downloadManager.query(DownloadManager.Query().setFilterById(downloadId))
      ?: return unknownSnapshot(downloadId)

    cursor.use {
      if (!it.moveToFirst()) return unknownSnapshot(downloadId)

      val status = it.getInt(it.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
      val downloaded = it.getLong(it.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
      val totalRaw = it.getLong(it.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
      val reasonIndex = it.getColumnIndex(DownloadManager.COLUMN_REASON)
      val fileNameIndex = it.getColumnIndex(DownloadManager.COLUMN_TITLE)
      val title = if (fileNameIndex >= 0 && !it.isNull(fileNameIndex)) it.getString(fileNameIndex) else null
      val localUri = resolveLocalUri(downloadId)

      return Bundle().apply {
        putDouble("downloadId", downloadId.toDouble())
        putString("status", mapStatus(status))
        putDouble("bytesDownloaded", maxOf(0L, downloaded).toDouble())
        putDouble("totalBytes", maxOf(0L, totalRaw).toDouble())
        if (status == DownloadManager.STATUS_FAILED && reasonIndex >= 0) {
          putString("reason", mapReason(it.getInt(reasonIndex)))
        } else {
          putString("reason", null)
        }
        putString("localUri", localUri)
        putString("fileName", title)
        putBoolean("canInstall", canInstallPackages())
      }
    }
  }

  private fun unknownSnapshot(downloadId: Long): Bundle = Bundle().apply {
    putDouble("downloadId", downloadId.toDouble())
    putString("status", "unknown")
    putDouble("bytesDownloaded", 0.0)
    putDouble("totalBytes", 0.0)
    putString("reason", "The system download record is no longer available.")
    putString("localUri", null)
    putString("fileName", null)
    putBoolean("canInstall", canInstallPackages())
  }

  private fun install(downloadId: Long): String {
    val cursor = downloadManager.query(DownloadManager.Query().setFilterById(downloadId))
      ?: return "not_found"

    var status = -1
    cursor.use {
      if (!it.moveToFirst()) return "not_found"
      status = it.getInt(it.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
    }

    if (status != DownloadManager.STATUS_SUCCESSFUL) return "not_ready"

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
      openInstallPermissionSettings()
      return "permission_required"
    }

    val apk = resolveDownloadedFile(downloadId)
    val apkUri = if (apk != null && apk.exists() && apk.length() > 0L) {
      FileProvider.getUriForFile(context, "${context.packageName}.apkupdater", apk)
    } else {
      downloadManager.getUriForDownloadedFile(downloadId) ?: return "missing"
    }

    return try {
      val intent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(apkUri, APK_MIME)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
      "launched"
    } catch (error: Exception) {
      "failed"
    }
  }

  private fun canInstallPackages(): Boolean {
    return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()
  }

  private fun openInstallPermissionSettings(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true
    return try {
      val intent = Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:${context.packageName}")
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    } catch (error: Exception) {
      try {
        context.startActivity(Intent(Settings.ACTION_SECURITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      } catch (_: Exception) {
        // Nothing else we can do; surface the state to JS instead.
      }
      false
    }
  }

  private fun resolveDownloadedFile(downloadId: Long): File? {
    val cursor = downloadManager.query(DownloadManager.Query().setFilterById(downloadId))
    if (cursor != null) {
      cursor.use {
        if (it.moveToFirst()) {
          val uriIndex = it.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI)
          if (uriIndex >= 0 && !it.isNull(uriIndex)) {
            val localUri = it.getString(uriIndex)
            if (localUri != null) {
              val parsed = Uri.parse(localUri)
              if (parsed.scheme == "file" && parsed.path != null) {
                return File(parsed.path!!)
              }
            }
          }
        }
      }
    }

    // Some Android builds report a content:// URI; fall back to the destination
    // filename recorded when the download was enqueued.
    val storedName = preferences.getString(fileKey(downloadId), null) ?: return null
    val downloadsDir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir
    return File(downloadsDir, storedName)
  }

  private fun fileKey(downloadId: Long): String = "apk_file_$downloadId"

  private fun resolveLocalUri(downloadId: Long): String? {
    val file = resolveDownloadedFile(downloadId) ?: return null
    return if (file.exists()) Uri.fromFile(file).toString() else null
  }

  private fun sanitizeFileName(fileName: String): String {
    val cleaned = fileName.replace(Regex("[^A-Za-z0-9._-]"), "-").trim('-', '.')
    return if (cleaned.isBlank()) "k-voice-update.apk" else cleaned
  }

  private fun mapStatus(status: Int): String = when (status) {
    DownloadManager.STATUS_PENDING -> "pending"
    DownloadManager.STATUS_RUNNING -> "downloading"
    DownloadManager.STATUS_PAUSED -> "paused"
    DownloadManager.STATUS_SUCCESSFUL -> "completed"
    DownloadManager.STATUS_FAILED -> "failed"
    else -> "unknown"
  }

  private fun mapReason(reason: Int): String = when (reason) {
    DownloadManager.ERROR_INSUFFICIENT_SPACE -> "Not enough free storage for the update."
    DownloadManager.ERROR_DEVICE_NOT_FOUND -> "The download storage is unavailable."
    DownloadManager.ERROR_CANNOT_RESUME -> "The download could not be resumed. Try again."
    DownloadManager.ERROR_FILE_ALREADY_EXISTS -> "The update file already exists."
    DownloadManager.ERROR_FILE_ERROR -> "Android could not write the update file."
    DownloadManager.ERROR_HTTP_DATA_ERROR -> "The update server returned invalid data."
    DownloadManager.ERROR_TOO_MANY_REDIRECTS -> "The update server redirected too many times."
    DownloadManager.ERROR_UNHANDLED_HTTP_CODE -> "The update server rejected the download request."
    else -> "The update download failed. Check your connection and try again."
  }

  companion object {
    private const val APK_MIME = "application/vnd.android.package-archive"
    private const val PREFERENCES_NAME = "expo_apk_updater"
  }
}