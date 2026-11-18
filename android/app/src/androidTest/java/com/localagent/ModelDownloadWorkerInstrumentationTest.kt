package com.localagent

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.ListenableWorker
import androidx.work.NetworkType
import androidx.work.WorkManager
import androidx.work.testing.TestListenableWorkerBuilder
import androidx.work.testing.WorkManagerTestInitHelper
import androidx.work.workDataOf
import expo.modules.backgrounddownloader.ModelDownloadWorker
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.TimeUnit

/**
 * AndroidX Test instrumentation for the WorkManager download pipeline.
 *
 * Real WorkManager/WorkerParameters objects exercise the coroutine worker on the
 * device, including the constraint contract used for model downloads.
 */
@RunWith(AndroidJUnit4::class)
class ModelDownloadWorkerInstrumentationTest {

    private lateinit var context: Context
    private val enqueuedTags = mutableListOf<String>()

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
    }

    @After
    fun tearDown() {
        enqueuedTags.forEach { tag ->
            WorkManager.getInstance(context).cancelAllWorkByTag(tag)
        }
    }

    private fun workManager(): WorkManager = try {
        WorkManager.getInstance(context)
    } catch (_: IllegalStateException) {
        WorkManagerTestInitHelper.initializeTestWorkManager(context)
        WorkManager.getInstance(context)
    }

    @Test
    fun workerWithoutJobIdReturnsFailure() = runBlocking {
        val worker = TestListenableWorkerBuilder<ModelDownloadWorker>(context).build()

        val result = worker.doWork()

        assertTrue("Expected Failure, got $result", result is ListenableWorker.Result.Failure)
    }

    @Test
    fun workerForUnknownJobReturnsFailure() = runBlocking {
        val worker = TestListenableWorkerBuilder<ModelDownloadWorker>(context)
            .setInputData(workDataOf(ModelDownloadWorker.KEY_JOB_ID to "instrumentation-missing-job"))
            .build()

        val result = worker.doWork()

        assertTrue("Expected Failure, got $result", result is ListenableWorker.Result.Failure)
    }

    @Test
    fun enqueueRegistersStorageAndNetworkConstraints() {
        val jobId = "instrumentation-${System.currentTimeMillis()}"
        val tag = "${ModelDownloadWorker.WORK_TAG_PREFIX}$jobId"
        enqueuedTags.add(tag)

        ModelDownloadWorker.enqueue(context, jobId, requiresUnmetered = true)

        val workInfos = workManager()
            .getWorkInfosByTag(tag)
            .get(10, TimeUnit.SECONDS)

        assertEquals(1, workInfos.size)
        val constraints = workInfos.single().constraints
        assertTrue(constraints.requiresStorageNotLow())
        assertEquals(NetworkType.UNMETERED, constraints.requiredNetworkType)
        assertTrue(workInfos.single().tags.contains(tag))
    }

    @Test
    fun enqueueWithoutUnmeteredRequirementUsesConnectedNetwork() {
        val jobId = "instrumentation-connected-${System.currentTimeMillis()}"
        val tag = "${ModelDownloadWorker.WORK_TAG_PREFIX}$jobId"
        enqueuedTags.add(tag)

        ModelDownloadWorker.enqueue(context, jobId, requiresUnmetered = false)

        val constraints = workManager()
            .getWorkInfosByTag(tag)
            .get(10, TimeUnit.SECONDS)
            .single()
            .constraints

        assertEquals(NetworkType.CONNECTED, constraints.requiredNetworkType)
    }
}
