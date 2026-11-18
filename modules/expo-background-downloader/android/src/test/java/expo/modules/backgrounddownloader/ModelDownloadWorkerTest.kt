package expo.modules.backgrounddownloader

import android.content.Context
import android.content.SharedPreferences
import androidx.work.Data
import androidx.work.ListenableWorker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withTimeout
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("ModelDownloadWorker coroutine behaviour")
class ModelDownloadWorkerTest {

    private fun worker(input: Data): ModelDownloadWorker {
        val prefs = mockk<SharedPreferences>(relaxed = true)
        every { prefs.getString("jobs", null) } returns null
        val context = mockk<Context>(relaxed = true)
        every { context.getSharedPreferences(any(), any()) } returns prefs
        val params = mockk<WorkerParameters>(relaxed = true)
        every { params.inputData } returns input
        return ModelDownloadWorker(context, params)
    }

    @Test
    fun `doWork fails when the job id input is missing`() = runTest {
        val result = worker(Data.EMPTY).doWork()

        assertTrue(result is ListenableWorker.Result.Failure)
    }

    @Test
    fun `doWork fails for a job that is no longer in the journal`() = runTest {
        val result = worker(workDataOf(ModelDownloadWorker.KEY_JOB_ID to "missing-job")).doWork()

        assertTrue(result is ListenableWorker.Result.Failure)
    }

    @Test
    fun `doWork completes without blocking the test dispatcher`() = runTest {
        val result = withTimeout(1_000) {
            worker(workDataOf(ModelDownloadWorker.KEY_JOB_ID to "missing-job")).doWork()
        }

        assertTrue(result is ListenableWorker.Result.Failure)
    }
}
