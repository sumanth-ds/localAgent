package expo.modules.backgrounddownloader

import org.json.JSONObject

/** Lifecycle states shared with the JavaScript download store. */
internal enum class DownloadStatus(val value: String) {
  QUEUED("queued"),
  DOWNLOADING("downloading"),
  PAUSED("paused"),
  COMPLETED("completed"),
  FAILED("failed"),
  CANCELLED("cancelled");

  companion object {
    fun from(value: String?): DownloadStatus =
      entries.firstOrNull { it.value == value } ?: QUEUED
  }
}

/**
 * One resumable transfer. Mutable fields are written by a single worker thread
 * and read by the module/polling thread, so every mutable field is @Volatile.
 */
internal class DownloadJob(
  val id: String,
  val url: String,
  val fileName: String,
  val relativeDirectory: String,
  val destinationPath: String,
  val title: String,
  val description: String,
  val expectedBytes: Long,
  @Volatile var status: DownloadStatus = DownloadStatus.QUEUED,
  @Volatile var bytesDownloaded: Long = 0L,
  @Volatile var totalBytes: Long = expectedBytes,
  @Volatile var speedBytesPerSecond: Long = 0L,
  @Volatile var error: String? = null,
  @Volatile var localUri: String? = null,
  @Volatile var updatedAt: Long = System.currentTimeMillis(),
  val createdAt: Long = System.currentTimeMillis(),
  val isWorkManager: Boolean = false,
  val requiresUnmetered: Boolean = false,
) {
  val partialPath: String
    get() = "$destinationPath.part"

  fun toJson(): JSONObject = JSONObject().apply {
    put("id", id)
    put("url", url)
    put("fileName", fileName)
    put("relativeDirectory", relativeDirectory)
    put("destinationPath", destinationPath)
    put("title", title)
    put("description", description)
    put("expectedBytes", expectedBytes)
    put("status", status.value)
    put("bytesDownloaded", bytesDownloaded)
    put("totalBytes", totalBytes)
    put("speedBytesPerSecond", speedBytesPerSecond)
    put("error", error)
    put("localUri", localUri)
    put("createdAt", createdAt)
    put("updatedAt", updatedAt)
    put("isWorkManager", isWorkManager)
    put("requiresUnmetered", requiresUnmetered)
  }

  companion object {
    fun fromJson(json: JSONObject): DownloadJob? {
      val id = json.optString("id").takeIf { it.isNotBlank() } ?: return null
      val url = json.optString("url").takeIf { it.isNotBlank() } ?: return null
      val destinationPath =
        json.optString("destinationPath").takeIf { it.isNotBlank() } ?: return null

      return DownloadJob(
        id = id,
        url = url,
        fileName = json.optString("fileName"),
        relativeDirectory = json.optString("relativeDirectory"),
        destinationPath = destinationPath,
        title = json.optString("title", "Download"),
        description = json.optString("description", ""),
        expectedBytes = json.optLong("expectedBytes", 0L),
        status = DownloadStatus.from(json.optString("status")),
        bytesDownloaded = json.optLong("bytesDownloaded", 0L),
        totalBytes = json.optLong("totalBytes", 0L),
        speedBytesPerSecond = json.optLong("speedBytesPerSecond", 0L),
        error = json.optStringOrNull("error"),
        localUri = json.optStringOrNull("localUri"),
        createdAt = json.optLong("createdAt", System.currentTimeMillis()),
        updatedAt = json.optLong("updatedAt", System.currentTimeMillis()),
        isWorkManager = json.optBoolean("isWorkManager", false),
        requiresUnmetered = json.optBoolean("requiresUnmetered", false),
      )
    }

    private fun JSONObject.optStringOrNull(key: String): String? =
      if (has(key) && !isNull(key)) getString(key) else null
  }
}
