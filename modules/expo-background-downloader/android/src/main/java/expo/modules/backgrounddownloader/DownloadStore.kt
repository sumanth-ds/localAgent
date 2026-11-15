package expo.modules.backgrounddownloader

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Small SharedPreferences-backed journal. The JavaScript layer also persists
 * download metadata, but the native journal lets the foreground service resume
 * a transfer after the process is recreated without waiting for React Native.
 */
internal object DownloadStore {
  private const val PREFERENCES_NAME = "expo_background_downloader"
  private const val KEY_JOBS = "jobs"

  fun load(context: Context): List<DownloadJob> {
    val raw = preferences(context).getString(KEY_JOBS, null) ?: return emptyList()
    return try {
      val array = JSONArray(raw)
      (0 until array.length()).mapNotNull { index ->
        val item = array.optJSONObject(index) ?: return@mapNotNull null
        DownloadJob.fromJson(item)
      }
    } catch (error: Exception) {
      emptyList()
    }
  }

  @Synchronized
  fun save(context: Context, jobs: Collection<DownloadJob>) {
    try {
      val array = JSONArray()
      jobs.forEach { array.put(it.toJson()) }
      preferences(context).edit().putString(KEY_JOBS, array.toString()).apply()
    } catch (_: Exception) {
      // Persistence is best-effort; active workers still report their state.
    }
  }

  private fun preferences(context: Context) =
    context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
}
