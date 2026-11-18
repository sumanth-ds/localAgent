package expo.modules.backgrounddownloader

import android.content.Context
import android.net.Uri
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.max

/**
 * Owns the in-process transfer queue. The foreground service keeps this process
 * alive while jobs are active; [DownloadStore] keeps the queue recoverable when
 * Android recreates the process.
 */
internal object DownloadRegistry {
  private val jobs = LinkedHashMap<String, DownloadJob>()
  private val executor = java.util.concurrent.Executors.newFixedThreadPool(2) { runnable ->
    Thread(runnable, "bg-download-worker").apply {
      isDaemon = true
    }
  }
  private val activeFutures = HashMap<String, java.util.concurrent.Future<*>>()
  private val workers = HashMap<String, Thread>()
  private val connections = HashMap<String, HttpURLConnection>()
  private var loaded = false

  @Synchronized
  private fun stopWorkerLocked(context: Context, id: String, isWorkManager: Boolean) {
    connections[id]?.disconnect()
    activeFutures[id]?.cancel(true)
    workers[id]?.interrupt()
    if (isWorkManager) {
      ModelDownloadWorker.cancel(context, id)
    }
  }

  @Synchronized
  fun ensureLoaded(context: Context) {
    if (loaded) return
    loaded = true
    DownloadStore.load(context).forEach { job -> jobs[job.id] = job }
  }

  @Synchronized
  fun all(): List<DownloadJob> = jobs.values.toList()

  @Synchronized
  fun snapshot(id: String): DownloadJob? = jobs[id]

  @Synchronized
  fun activeCount(): Int =
    jobs.values.count {
      it.status == DownloadStatus.DOWNLOADING || it.status == DownloadStatus.QUEUED
    }

  @Synchronized
  fun enqueue(
    context: Context,
    id: String,
    url: String,
    fileName: String,
    relativeDirectory: String,
    title: String,
    description: String,
    expectedBytes: Long,
    useWorkManager: Boolean = false,
    requiresUnmetered: Boolean = false,
  ): String {
    ensureLoaded(context)

    val safeName = sanitizeFileName(fileName)
    val safeRelative = sanitizeRelativeDirectory(relativeDirectory)
    val destination = if (safeRelative.isBlank()) {
      File(context.filesDir, safeName)
    } else {
      File(context.filesDir, "$safeRelative/$safeName")
    }
    destination.parentFile?.mkdirs()

    val previous = jobs[id]
    if (previous != null) {
      previous.status = DownloadStatus.CANCELLED
      stopWorkerLocked(context, id, previous.isWorkManager)
    }

    val job = DownloadJob(
      id = id,
      url = url,
      fileName = safeName,
      relativeDirectory = safeRelative,
      destinationPath = destination.absolutePath,
      title = title,
      description = description,
      expectedBytes = max(0L, expectedBytes),
      status = if (useWorkManager) DownloadStatus.QUEUED else DownloadStatus.DOWNLOADING,
      isWorkManager = useWorkManager,
      requiresUnmetered = requiresUnmetered,
    )
    jobs[id] = job
    DownloadStore.save(context, jobs.values)

    if (useWorkManager) {
      ModelDownloadWorker.enqueue(context, id, requiresUnmetered)
    } else {
      startLocked(context, job)
    }
    return id
  }

  @Synchronized
  fun start(context: Context, id: String) {
    ensureLoaded(context)
    val job = jobs[id] ?: return
    if (job.status == DownloadStatus.COMPLETED || job.status == DownloadStatus.CANCELLED) return

    // Flip the status first: an existing worker that is unwinding after a pause
    // will see DOWNLOADING in its cleanup path and restart the transfer.
    job.status = DownloadStatus.DOWNLOADING
    job.error = null
    job.speedBytesPerSecond = 0
    job.updatedAt = System.currentTimeMillis()
    DownloadStore.save(context, jobs.values)

    val existingFuture = activeFutures[id]
    if (existingFuture != null && !existingFuture.isDone && workers[id] !== Thread.currentThread()) {
      return
    }
    startLocked(context, job)
  }

  @Synchronized
  fun pause(context: Context, id: String): Boolean {
    ensureLoaded(context)
    val job = jobs[id] ?: return false
    if (job.status != DownloadStatus.DOWNLOADING && job.status != DownloadStatus.QUEUED) {
      return false
    }

    job.status = DownloadStatus.PAUSED
    job.speedBytesPerSecond = 0
    job.updatedAt = System.currentTimeMillis()
    stopWorkerLocked(context, id, job.isWorkManager)
    DownloadStore.save(context, jobs.values)
    return true
  }

  @Synchronized
  fun resume(context: Context, id: String): Boolean {
    ensureLoaded(context)
    val job = jobs[id] ?: return false
    if (job.status == DownloadStatus.COMPLETED || job.status == DownloadStatus.CANCELLED) {
      return false
    }
    if (job.isWorkManager) {
      job.status = DownloadStatus.QUEUED
      job.error = null
      job.speedBytesPerSecond = 0
      job.updatedAt = System.currentTimeMillis()
      DownloadStore.save(context, jobs.values)
      ModelDownloadWorker.enqueue(context, job.id, job.requiresUnmetered)
    } else {
      start(context, id)
    }
    return true
  }

  @Synchronized
  fun cancel(context: Context, id: String): Boolean {
    ensureLoaded(context)
    val job = jobs[id] ?: return false
    job.status = DownloadStatus.CANCELLED
    job.speedBytesPerSecond = 0
    job.error = null
    job.bytesDownloaded = 0
    job.updatedAt = System.currentTimeMillis()
    stopWorkerLocked(context, id, job.isWorkManager)
    File(job.partialPath).delete()
    DownloadStore.save(context, jobs.values)
    return true
  }

  @Synchronized
  fun remove(context: Context, id: String): Boolean {
    ensureLoaded(context)
    val job = jobs[id] ?: return false
    job.status = DownloadStatus.CANCELLED
    stopWorkerLocked(context, id, job.isWorkManager)
    File(job.partialPath).delete()
    File(job.destinationPath).delete()
    jobs.remove(id)
    DownloadStore.save(context, jobs.values)
    return true
  }

  @Synchronized
  fun pauseAll(context: Context) {
    ensureLoaded(context)
    jobs.values
      .filter { it.status == DownloadStatus.DOWNLOADING || it.status == DownloadStatus.QUEUED }
      .forEach { job ->
        job.status = DownloadStatus.PAUSED
        job.speedBytesPerSecond = 0
        job.updatedAt = System.currentTimeMillis()
        stopWorkerLocked(context, job.id, job.isWorkManager)
      }
    DownloadStore.save(context, jobs.values)
  }

  @Synchronized
  fun resumeAll(context: Context) {
    ensureLoaded(context)
    jobs.values
      .filter { it.status == DownloadStatus.PAUSED || it.status == DownloadStatus.QUEUED }
      .forEach { job -> resume(context, job.id) }
  }

  @Synchronized
  fun cancelAll(context: Context) {
    ensureLoaded(context)
    jobs.values
      .filter { it.status != DownloadStatus.COMPLETED }
      .forEach { job -> cancel(context, job.id) }
  }

  @Synchronized
  fun resumeInterrupted(context: Context) {
    ensureLoaded(context)
    jobs.values
      .filter { it.status == DownloadStatus.DOWNLOADING || it.status == DownloadStatus.QUEUED }
      .forEach { job ->
        if (job.isWorkManager) {
          ModelDownloadWorker.enqueue(context, job.id, job.requiresUnmetered)
        } else {
          start(context, job.id)
        }
      }
  }

  @Synchronized
  fun enqueueWorkManager(context: Context, id: String, requiresUnmetered: Boolean = false) {
    ensureLoaded(context)
    val job = jobs[id] ?: return
    ModelDownloadWorker.enqueue(context, job.id, requiresUnmetered)
  }

  private fun startLocked(context: Context, job: DownloadJob) {
    val existingFuture = activeFutures[job.id]
    if (existingFuture != null && !existingFuture.isDone && workers[job.id] !== Thread.currentThread()) {
      return
    }
    lateinit var future: java.util.concurrent.Future<*>
    future = executor.submit {
      synchronized(this) {
        workers[job.id] = Thread.currentThread()
      }
      try {
        runWorker(context.applicationContext, job)
      } finally {
        synchronized(this) {
          if (workers[job.id] === Thread.currentThread()) {
            workers.remove(job.id)
          }
          if (activeFutures[job.id] === future) {
            activeFutures.remove(job.id)
          }
        }
      }
    }
    activeFutures[job.id] = future
  }

  internal fun runWorker(
    context: Context,
    job: DownloadJob,
    isCancelled: (() -> Boolean)? = null
  ) {
    var connection: HttpURLConnection? = null

    try {
      val part = File(job.partialPath)
      part.parentFile?.mkdirs()

      var existingBytes = if (part.exists()) part.length() else 0L
      if (existingBytes > 0L && job.totalBytes > 0L && existingBytes > job.totalBytes) {
        part.delete()
        existingBytes = 0L
      }
      job.bytesDownloaded = existingBytes

      connection = openConnection(job.url, existingBytes)
      registerConnection(job.id, connection)

      if (connection.responseCode == HttpURLConnection.HTTP_OK && existingBytes > 0L) {
        // The origin ignored our Range request, so start the file over instead of
        // appending a second copy of the payload.
        connection.disconnect()
        part.delete()
        existingBytes = 0L
        job.bytesDownloaded = 0L
        connection = openConnection(job.url, 0L)
        registerConnection(job.id, connection)
      }

      if (connection.responseCode == 416 && existingBytes > 0L) {
        // The partial file is already at/over the total length. Discard it and
        // fetch the object from the beginning.
        connection.disconnect()
        part.delete()
        existingBytes = 0L
        job.bytesDownloaded = 0L
        connection = openConnection(job.url, 0L)
        registerConnection(job.id, connection)
      }

      val activeConnection = connection ?: throw IOException("Could not open the download connection.")
      val responseCode = activeConnection.responseCode
      if (responseCode !in 200..299) {
        throw IOException("The server returned HTTP $responseCode.")
      }

      val contentLength = activeConnection.contentLengthLong
      val hasKnownLength = contentLength > 0L
      val totalBytes = when {
        responseCode == HttpURLConnection.HTTP_PARTIAL && hasKnownLength ->
          existingBytes + contentLength
        hasKnownLength -> contentLength
        else -> max(job.expectedBytes, 0L)
      }
      job.totalBytes = totalBytes

      var writtenBytes = existingBytes
      var lastPersistAt = System.currentTimeMillis()
      var lastNotifyAt = 0L
      var sampleAt = System.currentTimeMillis()
      var sampleBytes = writtenBytes

      FileOutputStream(part, existingBytes > 0L).use { output ->
        activeConnection.inputStream.use { input ->
          val buffer = ByteArray(64 * 1024)
          while (job.status == DownloadStatus.DOWNLOADING && !Thread.currentThread().isInterrupted && !(isCancelled?.invoke() ?: false)) {
            val read = input.read(buffer)
            if (read < 0) break

            output.write(buffer, 0, read)
            writtenBytes += read
            job.bytesDownloaded = writtenBytes

            val now = System.currentTimeMillis()
            if (now - sampleAt >= 1000L) {
              val delta = writtenBytes - sampleBytes
              job.speedBytesPerSecond =
                if (delta > 0L) delta * 1000L / (now - sampleAt).coerceAtLeast(1L) else 0L
              sampleAt = now
              sampleBytes = writtenBytes
            }

            if (now - lastNotifyAt >= 500L) {
              DownloadNotifier.update(context, all())
              lastNotifyAt = now
            }
            if (now - lastPersistAt >= 1500L) {
              DownloadStore.save(context, all())
              lastPersistAt = now
            }
          }
        }
      }

      if (isCancelled?.invoke() == true) {
        job.status = DownloadStatus.QUEUED
        job.speedBytesPerSecond = 0L
        job.updatedAt = System.currentTimeMillis()
        return
      }

      if (job.status != DownloadStatus.DOWNLOADING) return
      if (hasKnownLength && writtenBytes < job.totalBytes) {
        throw IOException("The connection closed before the file finished downloading.")
      }

      val destination = File(job.destinationPath)
      destination.parentFile?.mkdirs()
      if (destination.exists()) destination.delete()
      if (!part.renameTo(destination)) {
        throw IOException("Could not move the completed download into place.")
      }

      job.bytesDownloaded = writtenBytes
      job.totalBytes = writtenBytes
      job.status = DownloadStatus.COMPLETED
      job.speedBytesPerSecond = 0L
      job.error = null
      job.localUri = Uri.fromFile(destination).toString()
      job.updatedAt = System.currentTimeMillis()
    } catch (error: Exception) {
      val wasInterrupted = isCancelled?.invoke() == true ||
        Thread.currentThread().isInterrupted ||
        error is java.io.InterruptedIOException ||
        error is InterruptedException ||
        job.status != DownloadStatus.DOWNLOADING

      if (wasInterrupted) {
        if (job.status == DownloadStatus.DOWNLOADING) {
          job.status = DownloadStatus.QUEUED
        }
        job.speedBytesPerSecond = 0L
        job.updatedAt = System.currentTimeMillis()
        return
      }
      if (job.status == DownloadStatus.DOWNLOADING) {
        job.status = DownloadStatus.FAILED
        job.speedBytesPerSecond = 0L
        job.error = error.message ?: "The download failed."
        job.updatedAt = System.currentTimeMillis()
      }
    } finally {
      connection?.disconnect()
      synchronized(this) {
        connections.remove(job.id)
        // Only clear the slot if this thread still owns it; a replaced job may
        // already have a fresh worker registered under the same id.
        if (workers[job.id] === Thread.currentThread()) {
          workers.remove(job.id)
        }
      }

      val current = synchronized(this) { jobs[job.id] }
      if (current != null && current.status == DownloadStatus.DOWNLOADING && !current.isWorkManager) {
        // A resume raced with this worker's teardown, or this job was replaced
        // by a retry. Start again instead of leaving DOWNLOADING with no thread.
        start(context, job.id)
        return
      }

      DownloadStore.save(context, all())
      DownloadNotifier.update(context, all())
      DownloadService.onJobFinished(context)
    }
  }

  @Synchronized
  private fun registerConnection(id: String, connection: HttpURLConnection) {
    connections[id] = connection
  }

  private fun openConnection(url: String, offsetBytes: Long): HttpURLConnection {
    val connection = URL(url).openConnection() as HttpURLConnection
    connection.connectTimeout = 15_000
    connection.readTimeout = 15_000
    connection.instanceFollowRedirects = true
    connection.setRequestProperty("User-Agent", "K-Voice/1.0 (Android)")
    connection.setRequestProperty("Accept", "*/*")
    connection.setRequestProperty("Accept-Encoding", "identity")
    if (offsetBytes > 0L) {
      connection.setRequestProperty("Range", "bytes=$offsetBytes-")
    }
    return connection
  }

  private fun sanitizeFileName(fileName: String): String {
    val base = fileName.substringAfterLast('/').substringAfterLast('\\')
    val cleaned = base.replace(Regex("[^A-Za-z0-9._-]"), "_").trim('_')
    return cleaned.ifBlank { "download.bin" }
  }

  private fun sanitizeRelativeDirectory(directory: String): String =
    directory
      .replace('\\', '/')
      .split('/')
      .map { it.trim() }
      .filter { it.isNotEmpty() && it != "." && it != ".." }
      .joinToString("/")
}
