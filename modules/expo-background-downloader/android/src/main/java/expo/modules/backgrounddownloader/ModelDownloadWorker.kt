package expo.modules.backgrounddownloader

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf

/**
 * Android WorkManager CoroutineWorker for reliable, constraint-aware model downloads (AUDIT-AND-003).
 *
 * Enforces OS-level constraints:
 * - NetworkType.UNMETERED (when requested, to prevent costly cellular downloads)
 * - RequiresStorageNotLow (prevents downloads when storage is critically depleted)
 * - Automatic OS rescheduling across process termination and reboots
 */
class ModelDownloadWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    companion object {
        const val KEY_JOB_ID = "job_id"
        const val KEY_REQUIRES_UNMETERED = "requires_unmetered"
        const val WORK_TAG_PREFIX = "model-download-"

        fun enqueue(context: Context, jobId: String, requiresUnmetered: Boolean = false) {
            val constraintsBuilder = Constraints.Builder()
                .setRequiresStorageNotLow(true)

            if (requiresUnmetered) {
                constraintsBuilder.setRequiredNetworkType(NetworkType.UNMETERED)
            } else {
                constraintsBuilder.setRequiredNetworkType(NetworkType.CONNECTED)
            }

            val workRequest = OneTimeWorkRequestBuilder<ModelDownloadWorker>()
                .setConstraints(constraintsBuilder.build())
                .setInputData(
                    workDataOf(
                        KEY_JOB_ID to jobId,
                        KEY_REQUIRES_UNMETERED to requiresUnmetered
                    )
                )
                .addTag("$WORK_TAG_PREFIX$jobId")
                .build()

            WorkManager.getInstance(context).enqueue(workRequest)
        }

        fun cancel(context: Context, jobId: String) {
            WorkManager.getInstance(context).cancelAllWorkByTag("$WORK_TAG_PREFIX$jobId")
        }
    }

    override suspend fun doWork(): Result {
        val jobId = inputData.getString(KEY_JOB_ID) ?: return Result.failure()
        DownloadRegistry.ensureLoaded(applicationContext)
        val job = DownloadRegistry.snapshot(jobId) ?: return Result.failure()

        return try {
            job.status = DownloadStatus.DOWNLOADING
            DownloadRegistry.runWorker(applicationContext, job) { isStopped }
            if (isStopped) {
                job.status = DownloadStatus.QUEUED
                DownloadStore.save(applicationContext, DownloadRegistry.all())
                return Result.retry()
            }
            when (job.status) {
                DownloadStatus.COMPLETED -> Result.success()
                DownloadStatus.PAUSED, DownloadStatus.QUEUED -> Result.retry()
                else -> Result.failure()
            }
        } catch (e: Exception) {
            android.util.Log.e("ModelDownloadWorker", "WorkManager download failed for job $jobId", e)
            if (isStopped) {
                job.status = DownloadStatus.QUEUED
                DownloadStore.save(applicationContext, DownloadRegistry.all())
            }
            Result.retry()
        }
    }
}
